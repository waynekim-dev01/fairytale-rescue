import Phaser from 'phaser';
import { config } from '../app/config';
import type { Scene, SceneObject } from '../content/schema/scene';
import { devState } from '../dev/dev-state';
import type { DropHit } from '../logic/drag';
import { bagSlotYs, bagStrip, fitScale, hitRect } from '../logic/layout';
import { startLoop } from '../motion/presets';
import { theme } from '../ui/theme';
import { ensureTexture, labelText } from '../ui/widgets';
import type { Layers } from './layers';

/**
 * 화면 위에 놓인 물체 하나.
 * holder(받침)는 계속 움직이기(숨쉬기·둥실·흔들)에, sprite(그림)는 한 번 움직이기(말랑·팝)에 쓴다.
 * 그림의 기준점은 아래 가운데라서 바닥을 딛고 움직인다.
 */
export interface ObjectView {
  data: SceneObject;
  holder?: Phaser.GameObjects.Container;
  sprite?: Phaser.GameObjects.Image;
  label?: Phaser.GameObjects.Text;
  /** 받침의 처음 자리 — 옮긴 물체(연출 move, v0.18)의 가운데를 셀 때 */
  home?: { x: number; y: number };
}

const DEPTH = { background: 0, objects: 10, actors: 500, labels: 900, bag: 1000 } as const;
/** veiled 물체의 진하기 — 안 보이지만 0은 아님 (Phaser는 진하기 0인 그림의 누르기를 안 받음) */
const VEILED_ALPHA = 0.01;

/**
 * 장면 화면 그리기 (설계안 5절 화면 배치). 장면 JSON대로만 그린다 — 장면 내용을 모른다.
 * 터치는 콜백으로 밖(장면 진행자)에 알린다.
 */
export class SceneView {
  readonly objects = new Map<string, ObjectView>();
  readonly background: Phaser.GameObjects.Image;
  readonly hero: Phaser.GameObjects.Container;
  /** 이 장면의 땅 높이 = 구조대원이 처음 서 있는 발 높이 (걸어가도 이보다 위로 뜨지 않음) */
  readonly heroGround: number;
  readonly boogi: Phaser.GameObjects.Container;
  readonly heroSprite: Phaser.GameObjects.Image;
  readonly boogiSprite: Phaser.GameObjects.Image;
  readonly pot: Phaser.GameObjects.Image;
  private readonly bagIcons = new Map<string, Phaser.GameObjects.Image>();
  private bagLabels: Phaser.GameObjects.Text[] = [];
  private bagExtras: Phaser.GameObjects.GameObject[] = [];
  /** 힌트 3단계에서 반짝이는 도구 (가방을 다시 그려도 유지) */
  private glowId: string | null = null;
  /** 잠깐 반짝일 도구 (3분 좁히기 때 남긴 두 도구) */
  private pulseIds: string[] = [];
  private pulseTimer?: number;
  private readonly actorLabels: Phaser.GameObjects.Text[] = [];
  /** 그리기 받침 표시 (임시 그림 라벨을 켰을 때만 — 진짜 그림에서는 배경이 받침을 보여 준다) */
  private readonly anchorMarks: (Phaser.GameObjects.Graphics | Phaser.GameObjects.Text)[] = [];
  private anchorsShown = false;
  private readonly bagSlots: number[];
  private readonly bagX: number;
  /** 끄는 중인 도구 (v0.15) */
  private draggingId: string | null = null;
  /** 멈춘 장면에서도 움직이는 물체의 계속 움직이기 (v0.18 restless) */
  private readonly restless = new Map<string, Phaser.Tweens.Tween>();
  /** 옮겨져 제자리에 없는 물체 — 다시 보여도 누를 수 없음 (연출 move, v0.18) */
  private readonly away = new Set<string>();
  /** 누를 때 나오는 연출을 바꾼 물체 (연출 큐 set_tap, v0.18 — 잠든 → 깬 뒤) */
  private readonly tapAnims = new Map<string, string>();

  onObjectTap: (id: string, pointer: Phaser.Input.Pointer) => void = () => {};
  onToolTap: (toolId: string, pointer: Phaser.Input.Pointer) => void = () => {};
  onPotTap: (pointer: Phaser.Input.Pointer) => void = () => {};
  onBoogiTap: (pointer: Phaser.Input.Pointer) => void = () => {};

  constructor(
    private readonly scene: Phaser.Scene,
    readonly data: Scene,
    private readonly layers: Layers,
  ) {
    const { design_width: W, design_height: H } = config.screen;
    const { touch, bag, actors } = config;
    const stage = layers.stage;
    const ui = layers.ui;

    // 배경
    this.background = scene.add
      .image(0, 0, ensureTexture(scene, data.background, W, H))
      .setOrigin(0)
      .setDisplaySize(W, H)
      .setDepth(DEPTH.background);
    stage.add(this.background);

    // 물체 (장면 JSON 순서 = 그리는 순서, 뒤에 적힌 것이 위)
    data.objects.forEach((o, i) => {
      const view: ObjectView = { data: o };
      if ('img' in o) {
        const sprite = scene.add
          .image(0, 0, ensureTexture(scene, o.img, o.w, o.h))
          .setOrigin(0.5, 1);
        const scale = fitScale(sprite.width, sprite.height, o.w, o.h);
        sprite.setScale(scale);
        const holder = scene.add.container(o.x, o.y + (sprite.height * scale) / 2, [sprite]);
        holder.setDepth(DEPTH.objects + i);
        stage.add(holder);
        const r = hitRect(sprite.width, sprite.height, scale, touch.hit_scale, touch.min_hit_px);
        sprite.setInteractive(
          new Phaser.Geom.Rectangle(r.x, r.y, r.w, r.h),
          Phaser.Geom.Rectangle.Contains,
        );
        sprite.on('pointerup', (p: Phaser.Input.Pointer) => this.onObjectTap(o.id, p));
        // 끌어다 놓기가 손가락 아래 물체를 찾을 때 (v0.15)
        sprite.setData('objId', o.id);
        // 장식의 "touch": false — 위에 그려져도 아래 물체 누르기·놓기를 가로막지 않음 (1-2 두더지, v0.15)
        if (o.role === 'deco' && o.touch === false) sprite.disableInteractive();
        view.holder = holder;
        view.home = { x: holder.x, y: holder.y };
        view.sprite = sprite;
        view.label = labelText(scene, o.x, o.y - o.h / 2, o.name).setDepth(DEPTH.labels);
        ui.add(view.label);
        if ('hidden' in o && o.hidden) this.setObjectVisible(o.id, false, view);
        // 처음엔 안 보이지만 누를 수 있음 (v0.18 1-3 어두운 구석의 실 끝). 0이면 Phaser가 누르기를 안 받음
        if ('veiled' in o && o.veiled) sprite.setAlpha(VEILED_ALPHA);
        // 멈춘 장면에서도 계속 움직이는 문제 물체 (v0.18 1-3 물레 바퀴)
        if ('restless' in o && o.restless) {
          const { preset, ...spec } = o.restless as Record<string, unknown> & { preset: string };
          const tw = startLoop(scene, holder, preset, spec);
          if (tw) this.restless.set(o.id, tw);
        }
      } else if (o.role === 'draw_target') {
        const g = scene.add.graphics().setDepth(DEPTH.labels - 1);
        for (const c of [o.a, o.b]) dashedCircle(g, c.x, c.y, config.draw_connect.anchor_radius_px);
        const label = labelText(scene, (o.a.x + o.b.x) / 2, (o.a.y + o.b.y) / 2, o.name).setDepth(
          DEPTH.labels,
        );
        // 받침은 처음엔 숨김 → 힌트 1단계 때 희미하게 (revealAnchors, 형 결정 2026-12-04)
        g.setAlpha(0);
        label.setAlpha(0);
        this.anchorMarks.push(g, label);
        ui.add([g, label]);
      }
      this.objects.set(o.id, view);
    });

    // 주인공 (발 기준)과 부기
    this.heroSprite = scene.add
      .image(0, 0, ensureTexture(scene, 'char_hero'))
      .setOrigin(0.5, 1)
      .setDisplaySize(actors.hero_w, actors.hero_h);
    this.hero = scene.add
      .container(data.actors.hero.x, data.actors.hero.y + actors.hero_h / 2, [this.heroSprite])
      .setDepth(DEPTH.actors);
    this.heroGround = this.hero.y;
    this.boogiSprite = scene.add
      .image(0, 0, ensureTexture(scene, 'char_boogi'))
      .setDisplaySize(actors.boogi_px, actors.boogi_px);
    this.boogi = scene.add
      .container(data.actors.boogi.x, data.actors.boogi.y, [this.boogiSprite])
      .setDepth(DEPTH.actors + 1);
    stage.add([this.hero, this.boogi]);
    this.boogiSprite.setInteractive();
    this.boogiSprite.on('pointerup', (p: Phaser.Input.Pointer) => this.onBoogiTap(p));
    const boogiLabel = labelText(
      scene,
      this.boogi.x,
      this.boogi.y - actors.boogi_px / 2,
      '부기',
    ).setDepth(DEPTH.labels);
    this.actorLabels.push(boogiLabel);
    // 부기가 날아다녀도 라벨이 따라가게 (라벨을 켰을 때만 보임)
    const follow = () => boogiLabel.setPosition(this.boogi.x, this.boogi.y - actors.boogi_px / 2);
    scene.events.on(Phaser.Scenes.Events.UPDATE, follow);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () =>
      scene.events.off(Phaser.Scenes.Events.UPDATE, follow),
    );

    // 가방 띠 (오른쪽 또는 왼쪽, config bag.side — 형 결정 ②).
    // 도구가 없는 결말 장면(v0.18 1-5)은 가방 띠·칸·냄비를 그리지 않는다 (배경이 그대로 보임)
    const hasBag = data.tools.length > 0;
    const strip = bagStrip(bag.side, bag.width_px, W);
    this.bagX = strip.cx;
    if (hasBag)
      ui.add(
        scene.add
          .rectangle(strip.x0, 0, bag.width_px, H, theme.panel, 0.92)
          .setOrigin(0)
          .setDepth(DEPTH.bag)
          .setStrokeStyle(4, theme.panelLine),
      );
    this.bagSlots = bagSlotYs(bag.slots, bag.icon_px, bag.slot_gap_px, config.ui.margin_px);
    // 가방 칸 그림 ui_bag_slot (그림 3차, 예전 둥근 네모 대신)
    for (const y of hasBag ? this.bagSlots : []) {
      ui.add(
        scene.add
          .image(strip.cx, y, ensureTexture(scene, 'ui_bag_slot', bag.icon_px, bag.icon_px))
          .setDisplaySize(bag.icon_px, bag.icon_px)
          .setDepth(DEPTH.bag),
      );
    }
    // 뚝딱 냄비: 가방 띠 맨 아래
    this.pot = scene.add
      .image(strip.cx, H - config.ui.margin_px - bag.pot_h / 2, ensureTexture(scene, 'ui_pot'))
      .setDisplaySize(bag.pot_w, bag.pot_h)
      .setDepth(DEPTH.bag + 1);
    ui.add(this.pot);
    this.pot.setInteractive();
    this.pot.setData('pot', true);
    this.pot.on('pointerup', (p: Phaser.Input.Pointer) => this.onPotTap(p));
    if (hasBag)
      this.actorLabels.push(
        labelText(scene, strip.cx, this.pot.y - bag.pot_h / 2, '뚝딱 냄비').setDepth(DEPTH.bag + 2),
      );
    else this.pot.setVisible(false).disableInteractive();
    ui.add(this.actorLabels);

    // 시작 가방: 숨은 도구(found_at)와 냄비로 만드는 도구(made)는 처음에 없다 (형 결정 4)
    this.renderBag(
      data.tools.filter((x) => !x.found_at && !x.made).map((x) => x.id),
      null,
      [],
    );

    this.applyLabels();
    const unsubscribe = devState.subscribe(() => this.applyLabels());
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, unsubscribe);
  }

  /**
   * 가방을 지금 상태대로 다시 그린다.
   * - slots: 칸별 도구(빈 칸은 null — 냄비에 갔거나 다 쓴 도구), selected: 손에 든 도구(크게 + 테두리), pot: 냄비에 든 도구(냄비 위 작게)
   * - dimmed: 3분 뒤 좁히기에서 흐리게 할 도구
   */
  renderBag(
    slots: (string | null)[],
    selected: string | null,
    pot: string[],
    dimmed?: Set<string>,
  ): void {
    const { bag } = config;
    for (const icon of this.bagIcons.values()) icon.destroy();
    this.bagIcons.clear();
    for (const l of this.bagLabels) l.destroy();
    this.bagLabels = [];
    for (const o of this.bagExtras) o.destroy();
    this.bagExtras = [];
    const tools = new Map(this.data.tools.map((x) => [x.id, x]));
    slots.forEach((id, i) => {
      const tool = id ? tools.get(id) : undefined;
      const y = this.bagSlots[i];
      if (!id || !tool || y === undefined) return;
      const size = bag.icon_px * (id === selected ? 1.0 : 0.88);
      if (id === selected) {
        const ring = this.scene.add
          .rectangle(this.bagX, y, bag.icon_px + 16, bag.icon_px + 16)
          .setStrokeStyle(10, 0xffb000)
          .setDepth(DEPTH.bag + 1);
        this.bagExtras.push(ring);
        this.layers.ui.add(ring);
      }
      // 끄는 중인 도구는 칸에 흐리게 남는다 (v0.15)
      const alpha = id === this.draggingId ? 0.3 : dimmed && !dimmed.has(id) ? 0.25 : 1;
      const icon = this.scene.add
        .image(this.bagX, y, ensureTexture(this.scene, tool.icon, 256, 256))
        .setDisplaySize(size, size)
        .setDepth(DEPTH.bag + 2)
        .setAlpha(alpha);
      icon.setInteractive();
      icon.setData('toolId', id);
      icon.on('pointerup', (p: Phaser.Input.Pointer) => this.onToolTap(id, p));
      this.bagIcons.set(id, icon);
      const label = labelText(this.scene, this.bagX, y + bag.icon_px / 2, tool.name).setDepth(
        DEPTH.bag + 3,
      );
      this.bagLabels.push(label);
      this.layers.ui.add([icon, label]);
    });
    // 힌트 3단계·좁히기: 도구 칸 테두리가 1초에 한 번 은은하게 (밝기 번쩍임 아님, 3번 넘게 금지 안쪽)
    const glowing = new Set([...(this.glowId ? [this.glowId] : []), ...this.pulseIds]);
    for (const id of glowing) {
      const glowY = this.bagSlots[slots.indexOf(id)];
      if (glowY === undefined) continue;
      const ring = this.scene.add
        .rectangle(this.bagX, glowY, bag.icon_px + 24, bag.icon_px + 24)
        .setStrokeStyle(12, theme.glow)
        .setDepth(DEPTH.bag + 1)
        .setAlpha(0.2);
      this.bagExtras.push(ring);
      this.layers.ui.add(ring);
      this.scene.tweens.add({
        targets: ring,
        alpha: 1,
        duration: 500 / config.hint.glow_per_sec,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      });
    }
    // 냄비에 든 도구: 냄비 위에 작게
    pot.forEach((id, i) => {
      const tool = tools.get(id);
      if (!tool) return;
      const small = bag.pot_w * 0.42;
      const x = this.pot.x + (i - (pot.length - 1) / 2) * small * 0.9;
      const img = this.scene.add
        .image(x, this.pot.y - bag.pot_h * 0.2, ensureTexture(this.scene, tool.icon, 256, 256))
        .setDisplaySize(small, small)
        .setDepth(DEPTH.bag + 2);
      this.bagExtras.push(img);
      this.layers.ui.add(img);
    });
    this.applyLabels();
  }

  setTapAnim(id: string, anim: string): void {
    this.tapAnims.set(id, anim);
  }

  /** 이 물체를 눌렀을 때 나올 연출 (바뀌었으면 바뀐 것) */
  tapAnimOf(id: string): string | undefined {
    return this.tapAnims.get(id);
  }

  /** 끄는 중인 도구 (칸에 흐리게). null이면 끝 */
  setDragging(id: string | null): void {
    if (this.draggingId === id) return;
    this.draggingId = id;
    this.redrawBag?.();
  }

  /** 가방 칸 자리 (도구 그림 가운데). 가방에 없으면 undefined */
  slotOf(id: string): { x: number; y: number } | undefined {
    const icon = this.bagIcons.get(id);
    return icon ? { x: icon.x, y: icon.y } : undefined;
  }

  /**
   * 손가락 아래 맨 위 물체 (끌어다 놓기, v0.15): 장면 물체·가방 도구·냄비.
   * 장면 버튼·부기·빈 곳은 "none". image는 밝힐 그림.
   */
  hitAt(p: Phaser.Input.Pointer): { hit: DropHit; image?: Phaser.GameObjects.Image } {
    const input = this.scene.input;
    const over = input.hitTestPointer(p);
    const sorted = input.sortGameObjects([...over], p);
    for (const g of sorted) {
      if (g.getData('uiButton') === true) return { hit: { kind: 'none' } };
      const image = g instanceof Phaser.GameObjects.Image ? g : undefined;
      const objId = g.getData('objId') as string | undefined;
      if (objId) {
        const role = this.objects.get(objId)?.data.role ?? 'deco';
        return { hit: { kind: 'object', id: objId, role }, image };
      }
      const toolId = g.getData('toolId') as string | undefined;
      if (toolId) return { hit: { kind: 'tool', id: toolId }, image };
      if (g.getData('pot') === true) return { hit: { kind: 'pot' }, image };
    }
    return { hit: { kind: 'none' } };
  }

  /** 도구 몇 개를 sec초 동안 은은하게 반짝 (3분 좁히기 때 남긴 두 도구) */
  pulseTools(ids: string[], sec: number): void {
    this.pulseIds = ids;
    window.clearTimeout(this.pulseTimer);
    this.pulseTimer = window.setTimeout(() => {
      this.pulseIds = [];
      if (this.scene.scene.isActive()) this.redrawBag?.();
    }, sec * 1000);
    this.redrawBag?.();
  }

  // ───── 멈춤 → 살아남이 묻는 것 (still-alive.ts StillHost) ─────

  breathers(): { id: string; holder: Phaser.GameObjects.Container }[] {
    const out: { id: string; holder: Phaser.GameObjects.Container }[] = [];
    for (const [id, v] of this.objects) {
      const role = v.data.role;
      if (
        v.holder &&
        (role === 'target' || role === 'prank' || role === 'hide_spot' || role === 'clue')
      ) {
        out.push({ id, holder: v.holder });
      }
    }
    return out;
  }

  boxOf(id: string): { x: number; y: number; w: number; h: number } | undefined {
    const o = this.objects.get(id)?.data;
    if (!o || o.role === 'draw_target') return undefined;
    return { x: o.x, y: o.y, w: o.w, h: o.h };
  }

  alives(): {
    id: string;
    holder: Phaser.GameObjects.Container;
    preset: string;
    spec: Record<string, unknown>;
  }[] {
    const out: ReturnType<SceneView['alives']> = [];
    for (const [id, v] of this.objects) {
      const o = v.data;
      if (v.holder && 'alive' in o && o.alive) {
        out.push({ id, holder: v.holder, preset: o.alive.preset, spec: o.alive });
      }
    }
    return out;
  }

  actors(): { hero?: Phaser.GameObjects.Container; boogi?: Phaser.GameObjects.Container } {
    return { hero: this.hero, boogi: this.boogi };
  }

  /** 힌트 3단계 반짝임 켜기/끄기 (null = 끄기) */
  setToolGlow(id: string | null): void {
    if (this.glowId === id) return;
    this.glowId = id;
    this.redrawBag?.();
  }

  /** 가방을 지금 상태로 다시 그리는 함수 (장면 진행자가 넣어 줌) */
  redrawBag?: () => void;

  /** 그림 바꾸기 (전 → 후). 상자 크기에 다시 맞추고 터치 영역도 다시 잡는다 */
  swapImage(id: string, key: string): void {
    const v = this.objects.get(id);
    const o = v?.data;
    if (!v?.sprite || !o || o.role === 'draw_target') return;
    const { touch } = config;
    v.sprite.setTexture(ensureTexture(this.scene, key, o.w, o.h));
    const scale = fitScale(v.sprite.width, v.sprite.height, o.w, o.h);
    v.sprite.setScale(scale).setData('motionBase', undefined);
    const r = hitRect(v.sprite.width, v.sprite.height, scale, touch.hit_scale, touch.min_hit_px);
    v.sprite.input?.hitArea.setTo(r.x, r.y, r.w, r.h);
  }

  toolIcon(id: string): Phaser.GameObjects.Image | undefined {
    return this.bagIcons.get(id);
  }

  /** restless 움직임을 sec초 동안 천천히 멈춤 (연출 stop, v0.18 1-3 물레) */
  stopRestless(id: string, sec: number): Promise<void> {
    const tw = this.restless.get(id);
    if (!tw) return Promise.resolve();
    this.restless.delete(id);
    return new Promise((resolve) => {
      this.scene.tweens.add({
        targets: tw,
        timeScale: 0,
        duration: sec * 1000,
        ease: 'Sine.easeOut',
        onComplete: () => {
          tw.remove();
          resolve();
        },
      });
    });
  }

  setObjectVisible(id: string, visible: boolean, view = this.objects.get(id)): void {
    if (!view?.holder) return;
    view.holder.setVisible(visible);
    // veiled 물체는 보이게 할 때 진하게 (v0.18)
    if (visible && 'veiled' in view.data && view.data.veiled) view.sprite?.setAlpha(1);
    // 숨은 물체는 누를 수 없다 (Phaser도 숨은 받침 아래는 안 잡지만 확실히)
    const o = view.data;
    const touchable = !(o.role === 'deco' && o.touch === false) && !this.away.has(o.id);
    if (view.sprite?.input) view.sprite.input.enabled = visible && touchable;
    view.label?.setVisible(visible && devState.labels);
  }

  /** 그리기 받침 점선·이름을 희미하게 보이기 (힌트 1단계, 한 번 나타나면 계속). 이름표 설정과 상관없음 */
  revealAnchors(): void {
    if (this.anchorsShown || this.anchorMarks.length === 0) return;
    this.anchorsShown = true;
    const c = config.draw_connect;
    this.scene.tweens.add({
      targets: this.anchorMarks,
      alpha: c.anchor_reveal_alpha,
      duration: c.anchor_reveal_sec * 1000,
      ease: 'Sine.easeOut',
    });
  }

  /** 물체의 가운데 (그리기 받침은 두 받침의 가운데). 옮긴 물체(연출 move)는 옮긴 자리 */
  centerOf(id: string): { x: number; y: number } | undefined {
    const v = this.objects.get(id);
    const o = v?.data;
    if (!o) return undefined;
    if (o.role === 'draw_target') return { x: (o.a.x + o.b.x) / 2, y: (o.a.y + o.b.y) / 2 };
    const d = this.movedBy(id);
    return { x: o.x + d.x, y: o.y + d.y };
  }

  /** 옮긴 거리 (연출 move, v0.18). 안 옮겼으면 0 */
  movedBy(id: string): { x: number; y: number } {
    const v = this.objects.get(id);
    if (!v?.holder || !v.home) return { x: 0, y: 0 };
    const base = v.holder.getData('motionBase') as { x: number; y: number } | undefined;
    // 계속 움직이기(둥실)가 받침을 흔들고 있으면 그 기준 자리로 센다
    const at = base ?? v.holder;
    return { x: at.x - v.home.x, y: at.y - v.home.y };
  }

  /**
   * 옮기는 물체를 앞으로 (연출 move, v0.18): 뒤에 적힌 물체(성문)에 가려지지 않게, 주인공보다도 앞에
   * (바구니에 탄 주인공 다리를 바구니가 가림). 처음 자리로 돌아오면 원래 순서로
   */
  bringFront(id: string, front: boolean): void {
    const v = this.objects.get(id);
    if (!v?.holder) return;
    const i = this.data.objects.findIndex((o) => o.id === id);
    v.holder.setDepth(front ? DEPTH.actors + 2 : DEPTH.objects + i);
  }

  /**
   * 옮기는 동안·옮겨진 동안은 누를 수 없게 (연출 move, v0.18) — 고양이가 고양이 문 앞에 있을 때
   * 문에 놓은 물약을 고양이가 가로채지 않게. 제자리로 돌아오면 다시 (숨김·touch:false는 그대로)
   */
  setTouchable(id: string, on: boolean): void {
    const v = this.objects.get(id);
    const o = v?.data;
    if (on) this.away.delete(id);
    else this.away.add(id);
    if (!v?.sprite?.input || !o) return;
    const touchable = !(o.role === 'deco' && o.touch === false);
    v.sprite.input.enabled = on && touchable && (v.holder?.visible ?? true);
  }

  /** 물체 이름표를 받침과 같이 옮김 (연출 move) */
  followLabel(id: string): void {
    const v = this.objects.get(id);
    const o = v?.data;
    if (!v?.label || !o || o.role === 'draw_target') return;
    const d = this.movedBy(id);
    v.label.setPosition(o.x + d.x, o.y - o.h / 2 + d.y);
  }

  private applyLabels(): void {
    const on = devState.labels;
    for (const v of this.objects.values()) {
      if (v.label) v.label.setVisible(on && (v.holder?.visible ?? true));
    }
    for (const l of [...this.bagLabels, ...this.actorLabels]) l.setVisible(on);
  }
}

/** 점선 동그라미 */
function dashedCircle(g: Phaser.GameObjects.Graphics, x: number, y: number, r: number): void {
  const dashes = 24;
  g.lineStyle(6, theme.anchor, 0.55);
  for (let i = 0; i < dashes; i += 2) {
    const a0 = (i / dashes) * Math.PI * 2;
    const a1 = ((i + 1) / dashes) * Math.PI * 2;
    g.beginPath();
    g.arc(x, y, r, a0, a1);
    g.strokePath();
  }
}
