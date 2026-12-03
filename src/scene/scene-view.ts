import Phaser from 'phaser';
import { config } from '../app/config';
import type { Scene, SceneObject, Tool } from '../content/schema/scene';
import { devState } from '../dev/dev-state';
import { bagSlotYs, bagStrip, fitScale, hitRect } from '../logic/layout';
import { theme } from '../ui/theme';
import { ensureTexture, labelText } from '../ui/widgets';

/** 화면 위에 놓인 물체 하나 */
export interface ObjectView {
  data: SceneObject;
  sprite?: Phaser.GameObjects.Image;
  label?: Phaser.GameObjects.Text;
}

const DEPTH = { background: 0, objects: 10, actors: 500, labels: 900, bag: 1000 } as const;

/**
 * 장면 화면 그리기 (설계안 5절 화면 배치). 장면 JSON대로만 그린다 — 장면 내용을 모른다.
 * 터치는 콜백으로 밖(장면 진행자)에 알린다.
 */
export class SceneView {
  readonly objects = new Map<string, ObjectView>();
  readonly hero: Phaser.GameObjects.Image;
  readonly boogi: Phaser.GameObjects.Image;
  readonly pot: Phaser.GameObjects.Image;
  private readonly bagIcons = new Map<string, Phaser.GameObjects.Image>();
  private readonly bagLabels: Phaser.GameObjects.Text[] = [];
  private readonly actorLabels: Phaser.GameObjects.Text[] = [];
  private readonly bagSlots: number[];
  private readonly bagX: number;
  private readonly unsubscribe: () => void;

  onObjectTap: (id: string, pointer: Phaser.Input.Pointer) => void = () => {};
  onToolTap: (toolId: string) => void = () => {};
  onPotTap: () => void = () => {};
  onBoogiTap: () => void = () => {};

  constructor(
    private readonly scene: Phaser.Scene,
    readonly data: Scene,
  ) {
    const { design_width: W, design_height: H } = config.screen;
    const { touch, bag, actors } = config;

    // 배경
    scene.add
      .image(0, 0, ensureTexture(scene, data.background, W, H))
      .setOrigin(0)
      .setDisplaySize(W, H)
      .setDepth(DEPTH.background);

    // 물체 (장면 JSON 순서 = 그리는 순서, 뒤에 적힌 것이 위)
    data.objects.forEach((o, i) => {
      const view: ObjectView = { data: o };
      if ('img' in o) {
        const sprite = scene.add.image(o.x, o.y, ensureTexture(scene, o.img, o.w, o.h));
        const scale = fitScale(sprite.width, sprite.height, o.w, o.h);
        sprite.setScale(scale).setDepth(DEPTH.objects + i);
        const r = hitRect(sprite.width, sprite.height, scale, touch.hit_scale, touch.min_hit_px);
        sprite.setInteractive(
          new Phaser.Geom.Rectangle(r.x, r.y, r.w, r.h),
          Phaser.Geom.Rectangle.Contains,
        );
        sprite.on('pointerup', (p: Phaser.Input.Pointer) => this.onObjectTap(o.id, p));
        if ('hidden' in o && o.hidden) sprite.setVisible(false);
        view.sprite = sprite;
        view.label = labelText(scene, o.x, o.y - o.h / 2, o.name).setDepth(DEPTH.labels);
        if ('hidden' in o && o.hidden) view.label.setVisible(false);
      }
      this.objects.set(o.id, view);
    });

    // 주인공과 부기
    this.hero = scene.add
      .image(data.actors.hero.x, data.actors.hero.y, ensureTexture(scene, 'char_hero'))
      .setDisplaySize(actors.hero_w, actors.hero_h)
      .setDepth(DEPTH.actors);
    this.boogi = scene.add
      .image(data.actors.boogi.x, data.actors.boogi.y, ensureTexture(scene, 'char_boogi'))
      .setDisplaySize(actors.boogi_px, actors.boogi_px)
      .setDepth(DEPTH.actors + 1);
    this.boogi.setInteractive();
    this.boogi.on('pointerup', () => this.onBoogiTap());
    this.actorLabels.push(
      labelText(scene, this.boogi.x, this.boogi.y - actors.boogi_px / 2, '부기').setDepth(
        DEPTH.labels,
      ),
    );

    // 가방 띠 (오른쪽 또는 왼쪽, config bag.side — 형 결정 ②)
    const strip = bagStrip(bag.side, bag.width_px, W);
    this.bagX = strip.cx;
    scene.add
      .rectangle(strip.x0, 0, bag.width_px, H, theme.panel, 0.92)
      .setOrigin(0)
      .setDepth(DEPTH.bag)
      .setStrokeStyle(4, theme.panelLine);
    this.bagSlots = bagSlotYs(bag.slots, bag.icon_px, bag.slot_gap_px, config.ui.margin_px);
    const g = scene.add.graphics().setDepth(DEPTH.bag);
    for (const y of this.bagSlots) {
      g.fillStyle(theme.slot, 0.9).fillRoundedRect(
        strip.cx - bag.icon_px / 2,
        y - bag.icon_px / 2,
        bag.icon_px,
        bag.icon_px,
        28,
      );
    }
    // 뚝딱 냄비: 가방 띠 맨 아래
    this.pot = scene.add
      .image(strip.cx, H - config.ui.margin_px - bag.pot_h / 2, ensureTexture(scene, 'ui_pot'))
      .setDisplaySize(bag.pot_w, bag.pot_h)
      .setDepth(DEPTH.bag + 1);
    this.pot.setInteractive();
    this.pot.on('pointerup', () => this.onPotTap());
    this.actorLabels.push(
      labelText(scene, strip.cx, this.pot.y - bag.pot_h / 2, '뚝딱 냄비').setDepth(DEPTH.bag + 2),
    );

    // 시작 가방: 숨은 도구(found_at)와 냄비로 만드는 도구(made)는 처음에 없다 (형 결정 4)
    for (const t of data.tools) {
      if (!t.found_at && !t.made) this.addTool(t);
    }

    this.applyLabels();
    this.unsubscribe = devState.subscribe(() => this.applyLabels());
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.unsubscribe());
  }

  /** 가방 빈 칸에 도구 넣기. 칸이 모자라면 false */
  addTool(tool: Tool): boolean {
    if (this.bagIcons.has(tool.id)) return true;
    const y = this.bagSlots[this.bagIcons.size];
    if (y === undefined) return false;
    const { bag } = config;
    const icon = this.scene.add
      .image(this.bagX, y, ensureTexture(this.scene, tool.icon, 256, 256))
      .setDisplaySize(bag.icon_px * 0.9, bag.icon_px * 0.9)
      .setDepth(DEPTH.bag + 1);
    icon.setInteractive();
    icon.on('pointerup', () => this.onToolTap(tool.id));
    this.bagIcons.set(tool.id, icon);
    this.bagLabels.push(
      labelText(this.scene, this.bagX, y + bag.icon_px / 2, tool.name).setDepth(DEPTH.bag + 2),
    );
    this.applyLabels();
    return true;
  }

  toolIcon(id: string): Phaser.GameObjects.Image | undefined {
    return this.bagIcons.get(id);
  }

  /** 물체의 가운데 (그리기 받침은 두 받침의 가운데) */
  centerOf(id: string): { x: number; y: number } | undefined {
    const o = this.objects.get(id)?.data;
    if (!o) return undefined;
    if (o.role === 'draw_target') return { x: (o.a.x + o.b.x) / 2, y: (o.a.y + o.b.y) / 2 };
    return { x: o.x, y: o.y };
  }

  private applyLabels(): void {
    const on = devState.labels;
    for (const v of this.objects.values()) {
      if (v.label) v.label.setVisible(on && (v.sprite?.visible ?? true));
    }
    for (const l of [...this.bagLabels, ...this.actorLabels]) l.setVisible(on);
  }
}
