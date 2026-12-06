import Phaser from 'phaser';
import { config } from '../app/config';
import { content } from '../app/content';
import { events } from '../app/events';
import { voice } from '../app/voice';
import { SubtitleView } from '../audio/subtitle-view';
import { sceneImageIds } from '../content/bundle';
import { COMMON_LINES } from '../content/required';
import type { Scene } from '../content/schema/scene';
import { devState } from '../dev/dev-state';
import { runFlow } from '../logic/flow';
import { nextAfterSolve, recordSolve } from '../logic/progress';
import { PARTICLE_KINDS, particleAssetId } from '../motion/catalog';
import { PlayController } from '../scene/controller';
import { type Layers, makeLayers } from '../scene/layers';
import { SceneView } from '../scene/scene-view';
import { StillAlive } from '../scene/still-alive';
import { progress, writeSave } from '../storage/save';
import { sayThenGo } from '../ui/say-then';
import { theme } from '../ui/theme';
import { imageButton } from '../ui/widgets';
import { afterTurn, changeScreen } from './transition';

/**
 * 장면 화면 (설계안 5절). 장면 JSON을 그리고, flow 목록대로 진행한다.
 *
 * 터치·가방·판정·연출·힌트·미션은 장면 진행자(PlayController)가 맡는다.
 * 장면은 색이 빠진 채 거의 멈춰 시작하고, 정답을 내면 그 자리에서 색과 움직임이 번져 돌아온다.
 */
export class SceneScreen extends Phaser.Scene {
  private story!: Scene;
  private view!: SceneView;
  private layers!: Layers;
  private still!: StillAlive;
  private play!: PlayController;
  private stopped = false;
  /** 장면 왼쪽 위 버튼들 (결말 그림을 찍을 때 잠깐 숨김) */
  private buttons: Phaser.GameObjects.Container[] = [];
  /** 꿈 구름에 붙인 스티커 (결말 그림 재료, v0.18 1-5) */
  private dream: { id: string; x: number; y: number }[] = [];

  constructor() {
    super('scene');
  }

  init(params: { sceneId: string }): void {
    const found = content.scenes.find((s) => s.id === params.sceneId);
    if (!found) throw new Error(`장면 ${params.sceneId}가 없어요`);
    this.story = found;
    this.stopped = false;
  }

  preload(): void {
    // 이 장면이 쓰는 그림만 불러온다 (이미 불러온 것은 건너뜀) — 설계안 7절
    const particles = PARTICLE_KINDS.map((k) => particleAssetId(k));
    for (const id of sceneImageIds(this.story, particles)) {
      const a = content.assets.get(id);
      if (a?.kind === 'image' && !this.textures.exists(id)) this.load.image(id, a.url);
    }
  }

  create(): void {
    // 임시 그림 이름표: 형 메뉴가 "장면대로"면 이 장면 JSON의 labels를 따름 (형 결정 2026-12-04)
    devState.setSceneLabels(this.story.labels);
    this.layers = makeLayers(this);
    this.view = new SceneView(this, this.story, this.layers);
    this.still = new StillAlive(this, this.layers, this.view);
    this.play = new PlayController(this, this.story, this.view, this.layers, this.still);
    // 나레이션은 화면을 탭하면 넘긴다 (기획안 5장 "기다릴 때")
    this.input.on('pointerdown', () => voice.queue.skip());
    voice.attach(new SubtitleView(this, 5000, this.layers.ui));
    this.sceneButtons();
    this.fpsReadout();
    this.dream = [];
    const offSticker = events.on((e) => {
      if (e.ev === 'sticker') this.dream.push({ id: e.id, x: e.x, y: e.y });
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.stopped = true;
      offSticker();
      voice.detach();
    });

    // 다시 하는 장면이면 문제 설명을 줄인다 (기획안 4장) — 기기에 저장된 진행으로
    const replay = progress().scenes[this.story.id]?.cleared === true;
    events.emit({ ev: 'scene_start', scene: this.story.id, replay });
    // 책장을 다 넘기고 조금 쉰 뒤에 첫 대사 (기획안 v0.19) — 그동안 장면은 색 빠진 채 거의 멈춰 있음
    void afterTurn().then(() => {
      if (!this.stopped) this.runStory(replay);
    });
  }

  /** 장면 흐름 (여는 말 → 놀이 → 끝) */
  private runStory(replay: boolean): void {
    void runFlow(
      this.story.flow,
      {
        line: async (name) => {
          const ref = this.story.lines[name];
          if (ref) await voice.say(ref, 3);
        },
        play: (stepId) => this.play.play(stepId),
        mission: (id) => this.play.mission(id),
        // 정답을 낸 대상 자리에서 번진다 (없으면 무대 가운데)
        revive: () => this.still.reviveAll(this.play.lastOrigin ?? this.stageCenter()),
        anim: (id) => this.play.storyAnim(id),
        outroNext: () => this.outroNext(),
        // 끝 그림: 목적지 대사 + 부기가 가리킴 (기획안 v0.15 R1) — 나레이션 순위
        goal: () => this.play.goal(3),
        // 가방 시범 (처음 한 번, v0.15)
        demo: (kind) => this.play.demo(kind),
      },
      { replay, stopped: () => this.stopped },
    ).then(() => {
      if (this.stopped) return;
      events.emit({ ev: 'scene_end', scene: this.story.id, answer: this.play.solvedBy });
      // 진행 저장: 깸 + 찾은 방법 도장 + 지도의 지금 장소 (기획안 v0.12)
      const pr = progress();
      const got = recordSolve(pr, this.story, this.play.solvedBy);
      pr.map_here[this.story.chapter] = this.story.scene_no;
      // 챕터 결말 장면 (v0.18 1-5): 챕터 도장 + 결말 그림 재료(붙인 꿈 스티커) 저장
      let chapterFirst = false;
      if (this.story.ending) {
        chapterFirst = !pr.chapters[this.story.chapter]?.done;
        pr.chapters[this.story.chapter] = { done: true, dream: [...this.dream] };
        events.emit({ ev: 'chapter_done', chapter: this.story.chapter, first: chapterFirst });
      }
      void writeSave();
      events.emit({
        ev: 'stamp',
        scene: this.story.id,
        answer: this.play.solvedBy ?? null,
        new_stamp: got.newStamp,
        first_clear: got.firstClear,
      });
      // 챕터 끝(결말 장면)은 책장을 넘겨, 그 밖은 짧게 흐려졌다 나타나며 끝 화면으로 (기획안 v0.19)
      const go = (ending?: string) =>
        changeScreen(
          this,
          'end',
          { sceneId: this.story.id, ...got, ending, chapterFirst },
          this.story.ending ? 'page-forward' : 'fade',
        );
      if (this.story.ending) this.endingShot(go);
      else go();
    });
  }

  /**
   * 장면 끝 대사: 깨고 나서 지도에서 다음에 반짝일 장소에 맞춘 대사 (장면 JSON outro_next).
   * 맞는 대사가 없으면 안 한다 — 아직 없는 장소를 가리키지 않게 (형 결정 2026-12-04)
   */
  private async outroNext(): Promise<void> {
    const byNext = this.story.outro_next;
    const ch = content.chapters.find((c) => c.id === this.story.chapter);
    if (!byNext || !ch) return;
    const sceneFor = (no: number) =>
      content.scenes.find((s) => s.chapter === ch.id && s.scene_no === no);
    const next = nextAfterSolve(
      ch.map.places,
      sceneFor,
      progress(),
      this.story,
      this.play.solvedBy,
      config.map.unlock_in_order,
    );
    const ref = next === null ? undefined : byNext[String(next)];
    events.emit({ ev: 'outro_next', next, line: ref ?? null });
    if (ref) await voice.say(ref, 3);
  }

  /**
   * 장면 왼쪽 위 버튼 2개 (그림 3차, 기획안 8장 "아이 화면 버튼" — 형 결정 2026-12-04):
   * 귀 = 다시 듣기(2순위: 나레이션은 끊고 정답 대사는 안 끊음, 힌트 시계 그대로) — 도구 쓰기 단계면
   * 끝 그림(기획안 v0.15), 그 밖엔 마지막 안내 대사(카드·연타·미션 질문 등),
   * 지도 = 부기가 "지도로 가자!" 한 뒤 지도로 (이 장면 진행은 저장 안 함)
   */
  private sceneButtons(): void {
    const s = config.ui.scene_button_px;
    const m = config.ui.margin_px;
    const x0 = config.bag.side === 'left' ? config.bag.width_px : 0;
    const y = m + s / 2;
    const listen = imageButton(this, x0 + m + s / 2, y, s, 'ui_btn_listen', () => {
      const ref = this.play.listen();
      events.emit({ ev: 'listen', id: ref ?? null });
    });
    const exit = imageButton(
      this,
      x0 + m * 2 + s * 1.5,
      y,
      s,
      'ui_btn_map',
      sayThenGo(this, COMMON_LINES.btnMap, () => {
        events.emit({ ev: 'scene_exit', scene: this.story.id });
        // 지도로 돌아갈 땐 책장을 거꾸로 (기획안 v0.19)
        changeScreen(
          this,
          'map',
          {
            chapterId: this.story.chapter,
            from: { sceneId: this.story.id, firstClear: false, newStamp: false },
          },
          'page-back',
        );
      }),
    );
    for (const b of [listen, exit]) {
      b.setDepth(990);
      this.layers.ui.add(b);
    }
    this.buttons = [listen, exit];
  }

  /**
   * 결말 그림 (v0.18 1-5): 버튼·자막을 숨기고 화면을 사진으로 찍어 끝 화면에 넘긴다.
   * 사진은 이번에 보여 주기만 한다 (저장하지 않음 — 용량, 설계안 16-1 PR-D).
   */
  private endingShot(go: (key?: string) => void): void {
    for (const b of this.buttons) b.setVisible(false);
    voice.detach();
    const key = `ending_${this.story.chapter}`;
    this.game.renderer.snapshot((img) => {
      if (!this.scene.isActive()) return;
      if (!(img instanceof HTMLImageElement)) {
        go();
        return;
      }
      if (this.textures.exists(key)) this.textures.remove(key);
      this.textures.addImage(key, img);
      go(key);
    });
  }

  private stageCenter(): { x: number; y: number } {
    const { design_width: W, design_height: H, subtitle_band } = config.screen;
    const x0 = config.bag.side === 'left' ? config.bag.width_px : 0;
    return { x: x0 + (W - config.bag.width_px) / 2, y: (H * (1 - subtitle_band)) / 2 };
  }

  /** 형 메뉴에서 "프레임 표시"를 켜면 왼쪽 위에 초당 프레임 (설계안 9절 성능 예산 확인용) */
  private fpsReadout(): void {
    const text = this.add
      .text(config.ui.margin_px, config.ui.margin_px, '', {
        fontFamily: theme.font,
        fontSize: `${config.ui.small_font_px}px`,
        color: '#c0392b',
        backgroundColor: '#ffffffcc',
      })
      .setDepth(9000);
    this.layers.ui.add(text);
    const tick = () => {
      text.setVisible(devState.fps);
      if (devState.fps) text.setText(`FPS ${Math.round(this.game.loop.actualFps)}`);
    };
    tick();
    const timer = setInterval(tick, 500);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => clearInterval(timer));
  }
}
