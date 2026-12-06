import Phaser from 'phaser';
import { config } from '../app/config';
import { content } from '../app/content';
import { events } from '../app/events';
import { voice } from '../app/voice';
import { playSfx } from '../audio/sfx';
import { SubtitleView } from '../audio/subtitle-view';
import { COMMON_LINES, ENGINE_SFX } from '../content/required';
import type { Chapter, MapPlace, Scene } from '../content/schema/scene';
import type { Pt } from '../logic/gestures';
import { fitScale, hitRect } from '../logic/layout';
import {
  herePlace,
  hopRoute,
  nextPlace,
  type PlaceState,
  placeStates,
  type StoneClear,
  stamps,
  standPoint,
  stonePath,
  trailPoints,
} from '../logic/progress';
import { burst } from '../motion/particles';
import { playOnce } from '../motion/presets';
import { cutTweens, tweenAsync } from '../motion/tween';
import { type Layers, makeLayers } from '../scene/layers';
import { StillAlive, type StillHost } from '../scene/still-alive';
import { progress, writeSave } from '../storage/save';
import { theme } from '../ui/theme';
import { ensureTexture, ripple } from '../ui/widgets';
import { afterTurn, changeScreen } from './transition';

interface PlaceView {
  data: MapPlace;
  holder: Phaser.GameObjects.Container;
  sprite: Phaser.GameObjects.Image;
  lock?: Phaser.GameObjects.Image;
  stampImgs: Phaser.GameObjects.Image[];
}

/** 지도에 돌아올 때 장면 끝 화면이 알려 주는 것 */
export interface MapReturn {
  sceneId: string;
  firstClear: boolean;
  newStamp: boolean;
}

const placeKey = (no: number) => `place_${no}`;

/**
 * 챕터 지도 (기획안 v0.12, 설계안 5-1절).
 * - 한 화면 지도: 장소 5개를 징검돌 길로 잇는다. 장소·위치는 챕터 JSON의 map (장면 내용을 모름)
 * - 안 깬 장소는 회색 스케치로 멈춤, 깬 장소는 그 자리만 색이 보이고 살아난 움직임 (장면과 같은 멈춤 → 살아남)
 * - 장소마다 찾은 방법 도장 칸 (정답 + 숨은 정답)
 * - 장소를 누르면 구조대원이 징검돌을 깡충깡충 뛰어가 장면 시작. 뛰는 중 탭하면 바로 도착
 * - 그리는 중·잠긴 장소는 자물쇠가 흔들리고 부기가 한마디
 * - 다음에 할 장소가 1초에 한 번 은은하게 반짝
 * - 구조대원·부기·이름표·도장·자물쇠는 늘 원래 색(부품 층)
 */
export class MapScreen extends Phaser.Scene {
  private chapter!: Chapter;
  private ret?: MapReturn;
  private layers!: Layers;
  private still!: StillAlive;
  private states = new Map<number, PlaceState>();
  private readonly places = new Map<number, PlaceView>();
  private hero!: Phaser.GameObjects.Container;
  private boogi!: Phaser.GameObjects.Container;
  private hereNo = 1;
  private hopping = false;
  /** 장소를 누른 그 손가락 — 그 손가락을 떼는 것은 "건너뛰기"로 치지 않는다 */
  private hopTapDown = -1;
  private skipHop = false;
  private readonly hopProxy = { t: 0 };

  constructor() {
    super('map');
  }

  init(data: { chapterId?: string; from?: MapReturn }): void {
    const c = content.chapters.find((x) => x.id === data.chapterId) ?? content.chapters[0];
    if (!c) throw new Error('챕터가 없어요');
    this.chapter = c;
    this.ret = data.from;
    this.places.clear();
    this.hopping = false;
    this.skipHop = false;
  }

  preload(): void {
    const m = this.chapter.map;
    for (const id of [m.background, m.stone, ...m.places.map((p) => p.img)]) {
      const a = content.assets.get(id);
      if (a?.kind === 'image' && !this.textures.exists(id)) this.load.image(id, a.url);
    }
  }

  create(): void {
    const { design_width: W, design_height: H } = config.screen;
    const m = this.chapter.map;
    const mc = config.map;
    this.layers = makeLayers(this);
    const { stage, ui } = this.layers;

    stage.add(
      this.add
        .image(0, 0, ensureTexture(this, m.background, W, H))
        .setOrigin(0)
        .setDisplaySize(W, H),
    );

    // 징검돌 (장소 사이를 엔진이 놓는다)
    const stones = stonePath(m.places, mc.stone_gap_px, mc.stone_zigzag_px, this.stoneClear());
    for (const seg of stones) {
      for (const s of seg) {
        stage.add(
          this.add
            .image(s.x, s.y, ensureTexture(this, m.stone, mc.stone_w, mc.stone_h))
            .setDisplaySize(mc.stone_w, mc.stone_h),
        );
      }
    }

    const pr = progress();
    this.states = placeStates(m.places, (no) => this.sceneFor(no), pr, mc.unlock_in_order);
    for (const pl of m.places) this.buildPlace(pl);

    this.still = new StillAlive(this, this.layers, this.stillHost());

    // 이미 깬 장소: 바로 색 + 움직임. 방금 처음 깬 장소는 아래에서 번지게
    const justCleared = this.ret?.firstClear
      ? this.sceneById(this.ret.sceneId)?.scene_no
      : undefined;
    for (const [no, st] of this.states) {
      if (st === 'cleared' && no !== justCleared) {
        void this.still.reviveObject(placeKey(no), { instant: true, alive: true });
      }
    }

    // 구조대원과 부기 (늘 원래 색)
    this.hereNo = herePlace(this.states, pr.map_here[this.chapter.id]);
    const here = this.placeData(this.hereNo);
    const at = here ? standPoint(here) : { x: W / 2, y: H / 2 };
    const heroImg = this.add
      .image(0, 0, ensureTexture(this, 'char_hero'))
      .setOrigin(0.5, 1)
      .setDisplaySize(config.actors.hero_w * mc.hero_scale, config.actors.hero_h * mc.hero_scale);
    this.hero = this.add.container(at.x, at.y, [heroImg]).setDepth(600);
    const bs = config.actors.boogi_px * mc.boogi_scale;
    const boogiImg = this.add.image(0, 0, ensureTexture(this, 'char_boogi')).setDisplaySize(bs, bs);
    this.boogi = this.add.container(0, 0, [boogiImg]).setDepth(601);
    this.placeBoogi();
    ui.add([this.hero, this.boogi]);

    this.showNextGlow();
    this.homeButton();
    this.storyButton();
    this.chapterStamp();

    voice.attach(new SubtitleView(this, 5000, ui));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => voice.detach());
    this.input.on('pointerup', (p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
      if (this.hopping) {
        // 장소를 누른 그 손가락이 떼어지는 것은 빼고, 뛰는 중 새로 누르면 바로 도착
        if (p.downTime !== this.hopTapDown) this.skip();
        return;
      }
      if (over.length === 0) ripple(this, p.x, p.y, ui);
    });

    // 성 쪽 물감 길: 이미 깬 만큼은 바로 (PR-A2)
    this.paintTrails(justCleared, false);
    // 책장을 다 넘기고 조금 쉰 뒤에 지도 연출·첫 말 (기획안 v0.19)
    void afterTurn().then(() => {
      if (this.scene.isActive()) this.arrive(justCleared);
    });
  }

  /** 지도에 도착한 뒤: 방금 깬 장소 색 번짐, 지도 첫 말, 챕터 완성 */
  private arrive(justCleared: number | undefined): void {
    const { design_width: W, design_height: H } = config.screen;
    const ui = this.layers.ui;
    // 방금 처음 깬 장소: 그 자리부터 색이 번지고, 성 쪽 길이 자란다
    if (justCleared !== undefined) {
      this.time.delayedCall(300, () => {
        const pv = this.places.get(justCleared);
        if (pv) burst(this, ui, 'sparkle', pv.data.x, pv.data.y, 'some');
        void this.still
          .reviveObject(placeKey(justCleared), { alive: true, sec: 1.2 })
          .then(() => this.paintTrails(justCleared, true));
      });
    }
    this.mapLine(justCleared);
    // 다섯 장소를 다 깨면 지도 전체가 살아난다 (챕터 완성)
    if ([...this.states.values()].every((s) => s === 'cleared')) {
      void this.still.reviveAll({ x: W / 2, y: H / 2 });
    }
  }

  // ───────────── 그리기 ─────────────

  private buildPlace(pl: MapPlace): void {
    const { stage, ui } = this.layers;
    const mc = config.map;
    const state = this.states.get(pl.scene_no) ?? 'drawing';
    const sprite = this.add.image(0, 0, ensureTexture(this, pl.img, pl.w, pl.h)).setOrigin(0.5, 1);
    const scale = fitScale(sprite.width, sprite.height, pl.w, pl.h);
    sprite.setScale(scale);
    const holder = this.add.container(pl.x, pl.y + (sprite.height * scale) / 2, [sprite]);
    stage.add(holder);
    const r = hitRect(
      sprite.width,
      sprite.height,
      scale,
      config.touch.hit_scale,
      config.touch.min_hit_px,
    );
    sprite.setInteractive(
      new Phaser.Geom.Rectangle(r.x, r.y, r.w, r.h),
      Phaser.Geom.Rectangle.Contains,
    );
    sprite.on('pointerup', (p: Phaser.Input.Pointer) => this.onPlaceTap(pl.scene_no, p));

    // 이름표 "1-2 가시덤불" (지도의 일부라 늘 보임)
    const chapterNo = Number(this.chapter.id.slice(2));
    ui.add(
      this.add
        .text(pl.x, pl.y - pl.h / 2 - 8, `${chapterNo}-${pl.scene_no} ${pl.title}`, {
          fontFamily: theme.font,
          fontSize: `${mc.title_font_px}px`,
          fontStyle: 'bold',
          color: theme.ink,
          stroke: '#ffffff',
          strokeThickness: 8,
        })
        .setOrigin(0.5, 1)
        .setDepth(500),
    );

    const view: PlaceView = { data: pl, holder, sprite, stampImgs: [] };
    if (state === 'drawing' || state === 'locked') {
      view.lock = this.add
        .image(pl.x, pl.y, ensureTexture(this, 'ui_lock'))
        .setDisplaySize(mc.lock_px, mc.lock_px * 1.15)
        .setDepth(510);
      ui.add(view.lock);
    }
    // 찾은 방법 도장 칸 (장면이 있는 장소만)
    const scene = this.sceneFor(pl.scene_no);
    if (scene) {
      const s = stamps(progress(), scene);
      const slots = [
        ...s.regular.map((id) => ({ id, hidden: false })),
        ...s.hidden.map((id) => ({ id, hidden: true })),
      ];
      const step = mc.stamp_px + mc.stamp_gap_px;
      const x0 = pl.x - ((slots.length - 1) * step) / 2;
      const y = pl.y + pl.h / 2 + mc.stamp_px * 0.65;
      slots.forEach((slot, i) => {
        const x = x0 + i * step;
        ui.add(
          this.add
            .image(x, y, ensureTexture(this, 'ui_stamp_slot'))
            .setDisplaySize(mc.stamp_px, mc.stamp_px)
            .setDepth(505),
        );
        if (slot.id) {
          const img = this.add
            .image(x, y, ensureTexture(this, slot.hidden ? 'ui_stamp_hidden' : 'ui_stamp'))
            .setDisplaySize(mc.stamp_px * 0.92, mc.stamp_px * 0.92)
            .setDepth(506);
          ui.add(img);
          view.stampImgs.push(img);
        }
      });
      // 방금 새 도장을 받은 장소: 도장이 "쾅"
      if (this.ret?.newStamp && this.ret.sceneId === scene.id) {
        const last = this.newestStamp(view, scene);
        if (last)
          this.time.delayedCall(500, () => void playOnce(this, last, 'pop', { overshoot: 1.5 }));
      }
    }
    this.places.set(pl.scene_no, view);
  }

  /**
   * 성 쪽 물감 길 (PR-A2): 깬 장소마다 그 자리에서 성까지 거리 × (깬 수 ÷ 장소 수)만큼, 성 자리에도
   * 깬 수만큼 커지는 물감. grow=false면 방금 깬 몫을 뺀 만큼 바로, grow=true면 방금 깬 몫이 자람.
   */
  private paintTrails(justCleared: number | undefined, grow: boolean): void {
    const castle = this.chapter.map.castle;
    if (!castle) return;
    const mc = config.map;
    const cleared = [...this.states].filter(([, s]) => s === 'cleared').map(([n]) => n);
    const total = this.states.size || 1;
    const now = cleared.length / total;
    const before = justCleared !== undefined ? (cleared.length - 1) / total : now;
    const spacing = mc.trail_px * 0.55;
    const r = mc.trail_px / 2;
    const stepMs = (mc.trail_sec * 1000) / 8;
    for (const no of cleared) {
      const pl = this.placeData(no);
      if (!pl) continue;
      const skip = Math.min(pl.w, pl.h) / 2;
      const was = no === justCleared ? 0 : before;
      const oldPts = trailPoints(pl, castle, was, spacing, skip);
      if (!grow) {
        for (const p of oldPts) void this.still.bloomAt(p.x, p.y, r, { instant: true });
        continue;
      }
      const newPts = trailPoints(pl, castle, now, spacing, skip).slice(oldPts.length);
      newPts.forEach((p, i) => {
        this.time.delayedCall(i * stepMs, () => void this.still.bloomAt(p.x, p.y, r, { sec: 0.5 }));
      });
    }
    const castleR = (f: number) => (mc.castle_px / 2) * f;
    if (!grow) {
      if (before > 0)
        void this.still.bloomAt(castle.x, castle.y, castleR(before), { instant: true });
    } else {
      this.time.delayedCall(mc.trail_sec * 1000, () => {
        burst(this, this.layers.ui, 'sparkle', castle.x, castle.y, 'few');
        void this.still.bloomAt(castle.x, castle.y, castleR(now), { sec: 0.8 });
      });
    }
  }

  /**
   * 지도 대사 (PR-A2): 처음 → "잠든 성으로 가는 지도야!" + "반짝이는 곳으로 가 볼까?",
   * 처음 깨고 돌아옴 → "성이 조금 깨어났어!"(첫 장소) / "점점 깨어나고 있어!",
   * 시작 화면에서 다시 들어옴 → "다시 왔네! 어디부터 할까?"
   */
  private mapLine(justCleared: number | undefined): void {
    const pr = progress();
    const key = `map:${this.chapter.id}`;
    let lines: string[] = [];
    if (!pr.seen.includes(key)) {
      pr.seen.push(key);
      void writeSave();
      lines = [COMMON_LINES.mapFirst, COMMON_LINES.mapPick];
    } else if (justCleared !== undefined) {
      const n = [...this.states.values()].filter((s) => s === 'cleared').length;
      lines = [n <= 1 ? COMMON_LINES.mapWake1 : COMMON_LINES.mapWake2];
    } else if (!this.ret) {
      lines = [COMMON_LINES.mapBack];
    }
    if (lines.length === 0) return;
    this.time.delayedCall(justCleared !== undefined ? 1200 : 400, async () => {
      for (const id of lines) {
        if (!this.scene.isActive()) return;
        await voice.say(id, 3);
      }
    });
  }

  /** 가장 최근에 찍은 도장 그림 */
  private newestStamp(view: PlaceView, scene: Scene): Phaser.GameObjects.Image | undefined {
    const found = progress().scenes[scene.id]?.found ?? [];
    const last = found.at(-1);
    const s = stamps(progress(), scene);
    const order = [...s.regular, ...s.hidden].filter((x) => x !== null);
    const i = last ? order.indexOf(last) : -1;
    return i >= 0 ? view.stampImgs[i] : undefined;
  }

  private placeBoogi(): void {
    const h = config.actors.hero_h * config.map.hero_scale;
    this.boogi.setPosition(this.hero.x - 70, this.hero.y - h * 0.95);
  }

  /** 다음에 할 장소: 1초에 한 번 이하로 은은하게 (번쩍임 규칙 안쪽) */
  private showNextGlow(): void {
    const no = nextPlace(this.states, (n) => this.sceneFor(n), progress());
    const pl = no === null ? undefined : this.placeData(no);
    if (!pl) return;
    const ring = this.add
      .ellipse(pl.x, pl.y, pl.w * 1.15, pl.h * 1.1)
      .setStrokeStyle(12, theme.glow)
      .setAlpha(0.15)
      .setDepth(490);
    this.layers.ui.add(ring);
    this.tweens.add({
      targets: ring,
      alpha: 0.85,
      duration: 500 / config.map.next_glow_per_sec,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
  }

  /** 왼쪽 위 "처음으로" (기획안의 "서재로" 자리) */
  private homeButton(): void {
    const s = config.map.home_button_px;
    const m = config.ui.margin_px;
    const btn = this.add
      .image(m + s / 2, m + s / 2, ensureTexture(this, 'ui_btn_home'))
      .setDisplaySize(s, s)
      .setDepth(700)
      .setInteractive();
    btn.on('pointerup', () => {
      if (this.hopping) return;
      void playOnce(this, btn, 'pop');
      this.time.delayedCall(150, () => this.scene.start('start'));
    });
    this.layers.ui.add(btn);
  }

  /** 챕터를 끝냈으면(결말 장면, v0.18) 지도 오른쪽 위에 큰 챕터 도장 — 성 자리가 있으면 그 옆 */
  private chapterStamp(): void {
    if (!progress().chapters[this.chapter.id]?.done) return;
    const size = config.ui.chapter_stamp_px;
    const m = config.ui.margin_px;
    const W = config.screen.design_width;
    const img = this.add
      .image(W - m - size / 2, m + size / 2, ensureTexture(this, 'ui_stamp'))
      .setDisplaySize(size, size)
      .setAngle(-12)
      .setDepth(650);
    this.layers.ui.add(img);
  }

  /** 처음으로 버튼 옆 "이야기" — 프롤로그 다시 보기 (PR-A2). 끝나면 이 지도로 돌아온다 */
  private storyButton(): void {
    const id = this.chapter.prologue;
    if (!id) return;
    const s = config.map.home_button_px;
    const m = config.ui.margin_px;
    const btn = this.add
      .image(m + s * 1.5 + m, m + s / 2, ensureTexture(this, 'ui_btn_story'))
      .setDisplaySize(s, s)
      .setDepth(700)
      .setInteractive();
    btn.on('pointerup', () => {
      if (this.hopping) return;
      void playOnce(this, btn, 'pop');
      events.emit({ ev: 'map_tap', place: 0, state: 'story' });
      this.time.delayedCall(150, () =>
        this.scene.start('story', {
          storyId: id,
          next: { key: 'map', data: { chapterId: this.chapter.id } },
        }),
      );
    });
    this.layers.ui.add(btn);
  }

  // ───────────── 누르기·깡충깡충 ─────────────

  private onPlaceTap(no: number, p: Phaser.Input.Pointer): void {
    if (this.hopping) {
      this.skip();
      return;
    }
    this.hopTapDown = p.downTime;
    const state = this.states.get(no) ?? 'drawing';
    events.emit({ ev: 'map_tap', place: no, state });
    const pv = this.places.get(no);
    if (!pv) return;
    if (state === 'drawing' || state === 'locked') {
      if (pv.lock) void playOnce(this, pv.lock, 'sway', { deg: 14, period_sec: 0.5 });
      void playOnce(this, pv.sprite, 'squash');
      voice.unlock();
      void voice.say(state === 'drawing' ? COMMON_LINES.mapDrawing : COMMON_LINES.mapLocked, 2);
      return;
    }
    const scene = this.sceneFor(no);
    if (!scene) return;
    playSfx(ENGINE_SFX.tap);
    void playOnce(this, pv.sprite, 'squash');
    void this.hopTo(no, scene);
  }

  /** 징검돌을 깡충깡충 → 도착하면 지금 장소 저장 → 장면 시작 */
  private async hopTo(no: number, scene: Scene): Promise<void> {
    const mc = config.map;
    const route = hopRoute(
      this.chapter.map.places,
      stonePath(this.chapter.map.places, mc.stone_gap_px, mc.stone_zigzag_px, this.stoneClear()),
      this.hereNo,
      no,
      mc.max_hops,
    );
    this.hopping = true;
    this.skipHop = false;
    for (const pt of route) {
      if (this.skipHop) break;
      await this.hop(pt);
    }
    const last = route.at(-1);
    if (last) this.hero.setPosition(last.x, last.y);
    this.placeBoogi();
    this.hereNo = no;
    progress().map_here[this.chapter.id] = no;
    void writeSave();
    this.time.delayedCall(mc.start_delay_sec * 1000, () => {
      // 책장을 넘겨 장면으로 (기획안 v0.19)
      if (this.scene.isActive()) changeScreen(this, 'scene', { sceneId: scene.id }, 'page-forward');
    });
  }

  /** 한 번 뛰기: 직선으로 가면서 위로 포물선 */
  private hop(to: Pt): Promise<void> {
    const from = { x: this.hero.x, y: this.hero.y };
    const h = config.map.hop_height_px;
    this.hopProxy.t = 0;
    return tweenAsync(this, {
      targets: this.hopProxy,
      t: 1,
      duration: config.map.hop_sec * 1000,
      ease: 'Linear',
      onUpdate: () => {
        const t = this.hopProxy.t;
        this.hero.setPosition(
          from.x + (to.x - from.x) * t,
          from.y + (to.y - from.y) * t - Math.sin(Math.PI * t) * h,
        );
        this.placeBoogi();
      },
    });
  }

  /** 뛰는 중 탭: 바로 도착 (기획안 "탭하면 건너뜀") */
  private skip(): void {
    this.skipHop = true;
    cutTweens(this, this.hopProxy);
  }

  /** 징검돌이 비울 장소 둘레 (config) */
  private stoneClear(): StoneClear {
    const c = config.map.stone_clear_px;
    return { ...c, stone: config.map.stone_h / 2 };
  }

  // ───────────── 찾기 ─────────────

  private sceneFor(no: number): Scene | undefined {
    return content.scenes.find((s) => s.chapter === this.chapter.id && s.scene_no === no);
  }

  private sceneById(id: string): Scene | undefined {
    return content.scenes.find((s) => s.id === id);
  }

  private placeData(no: number): MapPlace | undefined {
    return this.chapter.map.places.find((p) => p.scene_no === no);
  }

  /** 멈춤 → 살아남에 알려 줄 것: 장소가 물체 */
  private stillHost(): StillHost {
    return {
      breathers: () =>
        [...this.places.values()].map((v) => ({ id: placeKey(v.data.scene_no), holder: v.holder })),
      boxOf: (id) => {
        const v = [...this.places.values()].find((x) => placeKey(x.data.scene_no) === id);
        return v ? { x: v.data.x, y: v.data.y, w: v.data.w, h: v.data.h } : undefined;
      },
      alives: () =>
        [...this.places.values()]
          .filter((v) => v.data.alive)
          .map((v) => ({
            id: placeKey(v.data.scene_no),
            holder: v.holder,
            preset: v.data.alive?.preset ?? 'breathe',
            spec: v.data.alive ?? {},
          })),
      actors: () => ({}),
    };
  }
}
