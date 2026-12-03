import Phaser from 'phaser';
import { config } from '../app/config';
import { content } from '../app/content';
import { session } from '../app/session';
import { voice } from '../app/voice';
import { SubtitleView } from '../audio/subtitle-view';
import { sceneImageIds } from '../content/bundle';
import { COMMON_LINES } from '../content/required';
import type { Scene } from '../content/schema/scene';
import { devState } from '../dev/dev-state';
import { runFlow } from '../logic/flow';
import { PARTICLE_KINDS, particleAssetId } from '../motion/catalog';
import { playOnce } from '../motion/presets';
import { type Layers, makeLayers } from '../scene/layers';
import { SceneView } from '../scene/scene-view';
import { StillAlive } from '../scene/still-alive';
import { theme } from '../ui/theme';
import { ripple, textButton } from '../ui/widgets';

/**
 * 장면 화면 (설계안 5절). 장면 JSON을 그리고, flow 목록대로 진행한다.
 *
 * 지금(6단계까지): 조작 방식(7~9단계)과 미션(10단계)이 아직 없어서, 놀이 단계와 미션은
 * 아래 왼쪽의 회색 "임시: 다음" 버튼으로 넘긴다. 그 단계들이 생기면 버튼은 사라진다.
 * 장면은 색이 빠진 채 거의 멈춰 시작하고, 마지막 놀이 단계를 넘기면 색과 움직임이 돌아온다.
 */
export class SceneScreen extends Phaser.Scene {
  private story!: Scene;
  private view!: SceneView;
  private layers!: Layers;
  private still!: StillAlive;
  private stopped = false;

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
    this.layers = makeLayers(this);
    this.view = new SceneView(this, this.story, this.layers);
    this.still = new StillAlive(this, this.layers, this.view);
    // 손끝 반응: 누르면 바로 "말랑" (설계안 9절 움직임 3층)
    this.view.onObjectTap = (id) => this.poke(this.view.objects.get(id)?.sprite);
    this.view.onToolTap = (id) => this.poke(this.view.toolIcon(id));
    this.view.onPotTap = () => this.poke(this.view.pot);
    this.view.onBoogiTap = () => this.poke(this.view.boogiSprite);
    this.input.on('pointerup', (p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
      if (over.length === 0) ripple(this, p.x, p.y, this.layers.ui);
    });
    // 나레이션은 화면을 탭하면 넘긴다 (기획안 5장 "기다릴 때")
    this.input.on('pointerdown', () => voice.queue.skip());
    voice.attach(new SubtitleView(this, 5000, this.layers.ui));
    this.fpsReadout();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.stopped = true;
      voice.detach();
    });

    const replay = session.hasPlayed(this.story.id);
    void runFlow(
      this.story.flow,
      {
        line: async (name) => {
          const ref = this.story.lines[name];
          if (ref) await voice.say(ref, 3);
        },
        play: (stepId) => this.tempNext(`놀이: ${stepId}`),
        mission: (id) => this.tempNext(`미션: ${id}`),
        // 7단계부터는 정답 대상 자리에서 번진다. 지금은 무대 가운데에서.
        revive: () => this.still.reviveAll(this.stageCenter()),
        replayGreeting: async () => {
          await voice.say(COMMON_LINES.replay, 3);
        },
      },
      { replay, stopped: () => this.stopped },
    ).then(() => {
      if (this.stopped) return;
      session.markPlayed(this.story.id);
      this.scene.start('end', { sceneId: this.story.id });
    });
  }

  /** 누르면 바로 "말랑" */
  private poke(target?: Phaser.GameObjects.Image): void {
    if (target) void playOnce(this, target, 'squash');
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

  /** 임시: 아직 없는 조작·미션을 넘기는 회색 버튼 (7~10단계에서 없어진다) */
  private tempNext(what: string): Promise<void> {
    return new Promise((resolve) => {
      const ui = config.ui;
      const btn = textButton(
        this,
        ui.margin_px + ui.temp_button_font_px * 8,
        config.screen.design_height - ui.margin_px - ui.temp_button_font_px,
        ui.temp_button_font_px * 16,
        ui.temp_button_font_px * 1.8,
        `임시: ${what} 다음 ▶`,
        ui.temp_button_font_px,
        () => {
          btn.destroy();
          resolve();
        },
        theme.temp,
      ).setDepth(3000);
      this.layers.ui.add(btn);
    });
  }
}
