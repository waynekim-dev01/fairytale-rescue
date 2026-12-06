import { test as base, expect, type Page } from '@playwright/test';

/**
 * 브라우저 시험 도우미: 게임을 손가락처럼 누른다 (설계안 12절).
 * 물체는 이름으로 찾고(시험 빌드의 `window.__ftr` 손잡이), 누르는 건 진짜 마우스로 한다.
 * 좌표는 2560×1600 게임 기준 → 화면(캔버스) 위치로 바꿔서 누른다.
 */

export interface LoggedEvent {
  ev: string;
  [key: string]: unknown;
}

/** 브라우저 쪽에서 쓰는 최소한의 모양 (evaluate 안에서만 씀) */
interface Pos {
  x: number;
  y: number;
}
interface Ftr {
  game: {
    scene: {
      getScene(key: string): GameScene | null;
      isActive(key: string): boolean;
    };
  };
  log: LoggedEvent[];
}
interface GameScene {
  scene: { start(key: string, data?: unknown): void };
  children: { list: unknown[] };
  play?: {
    currentStep: string | null;
    isBusy: boolean;
    overlay: { stones?: (Pos & { n: number })[] } | null;
    active: { plugins: { cards?: { box: Pos }[] }[] } | null;
  };
  view?: {
    toolIcon(id: string): { getWorldTransformMatrix(): { tx: number; ty: number } } | undefined;
    centerOf(id: string): Pos | undefined;
    objects: Map<
      string,
      { data: { role: string; x?: number; y?: number; w?: number; h?: number } }
    >;
  };
}
/** 브라우저 안의 시험 손잡이. evaluate 함수는 브라우저로 따로 넘어가므로 그 안에서 직접 꺼낸다 */
type W = { __ftr: Ftr };

/** 한 동작을 기다리는 최대 시간. GitHub 시험 컴퓨터는 그래픽을 소프트웨어로 그려서 여기보다 몇 배 느리다 */
const WAIT_MS = 180_000;

export class Game {
  /** 바깥 주소로 나간 요청 (0건이어야 함) */
  readonly external: string[] = [];
  readonly errors: string[] = [];

  constructor(readonly page: Page) {}

  /** 시작 화면까지 연다. 바깥 주소 요청은 막고 적어 둔다 */
  async open(): Promise<void> {
    const { page } = this;
    page.on('pageerror', (e) => this.errors.push(e.message));
    // 기기 음성은 끈다 (자막만): 게임 흐름 시험이라 음성은 상관없고, 시험 컴퓨터의 음성은
    // 끝 신호가 안 와서 대사마다 안전 시간을 다 채울 수 있다 [추정]. 태블릿 음성은 형이 손으로 확인.
    await page.addInitScript(() => {
      Object.defineProperty(window, 'speechSynthesis', {
        get: () => undefined,
        configurable: true,
      });
    });
    await page.route('**/*', (route) => {
      const url = new URL(route.request().url());
      if (url.hostname === 'localhost' || url.protocol === 'data:' || url.protocol === 'blob:') {
        return route.continue();
      }
      this.external.push(url.href);
      return route.abort();
    });
    // E2E_CPU_SLOWDOWN=3 이면 크롬을 3배 느리게 (느린 GitHub 시험 컴퓨터 흉내 — 시험이 버티는지 확인용)
    const slow = Number(process.env.E2E_CPU_SLOWDOWN ?? 0);
    if (slow > 1) {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: slow });
    }
    await page.goto('./');
    await page.waitForFunction(() => {
      const f = (window as unknown as { __ftr?: Ftr }).__ftr;
      return !!f && f.game.scene.isActive('start');
    });
  }

  private box?: { x: number; y: number; width: number; height: number };

  /** 게임 좌표 → 화면 좌표 (캔버스 위치는 한 번만 물어봄 — 느린 시험 컴퓨터에서 왕복을 줄이려고) */
  async toScreen(x: number, y: number): Promise<[number, number]> {
    this.box ??= (await this.page.locator('canvas').boundingBox()) ?? undefined;
    const box = this.box;
    if (!box) throw new Error('캔버스가 없어요');
    return [box.x + (x / 2560) * box.width, box.y + (y / 1600) * box.height];
  }

  async tapAt(x: number, y: number): Promise<void> {
    await this.settle();
    const [sx, sy] = await this.toScreen(x, y);
    await this.page.mouse.click(sx, sy);
  }

  /**
   * 화면 전환(책장 넘기기·흐려짐, 기획안 v0.19)이 끝날 때까지 — 넘기는 동안은 터치가 막혀서
   * 누르면 사라진다. 시험 빌드는 전환 시간이 짧다 (config transition.test_time_scale)
   */
  async settle(): Promise<void> {
    await this.page.waitForFunction(
      () => !(window as unknown as { __ftr: { turning?: () => boolean } }).__ftr.turning?.(),
      null,
      { timeout: WAIT_MS },
    );
  }

  /** 지금 켜진 화면 */
  async screen(): Promise<string> {
    return this.page.evaluate(() => {
      const s = (window as unknown as W).__ftr.game.scene;
      return ['start', 'map', 'scene', 'end'].find((k) => s.isActive(k)) ?? 'other';
    });
  }

  /**
   * 처음 한 번 시범(가방·합치기·그리기, 기획안 v0.15)을 "봤음"으로 적는다 — 저장된 진행에 바로.
   * GitHub 시험 컴퓨터는 그래픽을 소프트웨어로 그려서 게임 속 움직임이 수십 배 느리다:
   * 가방 시범 하나에 1분 반이 걸려 답 경로 시험의 기다림 한도를 넘는다. 시범은 demo.spec.ts가 따로 시험.
   */
  async skipDemos(): Promise<void> {
    await this.page.evaluate(() => {
      const pr = (
        window as unknown as { __ftr: { progress(): { seen: string[] } } }
      ).__ftr.progress();
      for (const k of ['demo:bag', 'demo:combine', 'demo:draw', 'demo:sticker', 'demo:tilt'])
        if (!pr.seen.includes(k)) pr.seen.push(k);
    });
  }

  /**
   * 시작 화면 → 지도. 처음 켤 때 나오는 프롤로그(PR-A2)는 건너뛴다 — 프롤로그 자체는 story.spec.ts가 시험.
   * (이야기 화면의 finish()는 "본 것"으로 적고 지도로 보낸다). 시범도 건너뛴다 ({ demos: true }면 그대로)
   */
  async openMap(opts: { demos?: boolean } = {}): Promise<void> {
    if (!opts.demos) await this.skipDemos();
    await this.tapAt(1280, 960);
    await this.page.waitForFunction(
      () => {
        const g = (window as unknown as W).__ftr.game;
        return g.scene.isActive('map') || g.scene.isActive('story');
      },
      null,
      { timeout: WAIT_MS },
    );
    await this.page.evaluate(() => {
      const g = (window as unknown as W).__ftr.game;
      if (g.scene.isActive('story'))
        (g.scene.getScene('story') as unknown as { finish(): void }).finish();
    });
    await this.page.waitForFunction(
      () => (window as unknown as W).__ftr.game.scene.isActive('map'),
      null,
      { timeout: WAIT_MS },
    );
    await this.page.waitForTimeout(300);
  }

  /** 지도에서 장소(장면 번호)를 누른다 */
  async tapPlace(sceneNo: number): Promise<void> {
    const pos = await this.page.evaluate((no) => {
      const m = (window as unknown as W).__ftr.game.scene.getScene('map') as unknown as {
        places: Map<number, { data: Pos }>;
      };
      const pl = m.places.get(no);
      return pl ? { x: pl.data.x, y: pl.data.y } : null;
    }, sceneNo);
    if (!pos) throw new Error(`지도에 장소 ${sceneNo}가 없어요`);
    await this.tapAt(pos.x, pos.y);
  }

  /** 지도의 장소 상태 (그리는 중·잠김·열림·깸)와 찍힌 도장 수 */
  async placeInfo(sceneNo: number): Promise<{ state: string; stamps: number }> {
    return this.page.evaluate((no) => {
      const m = (window as unknown as W).__ftr.game.scene.getScene('map') as unknown as {
        states: Map<number, string>;
        places: Map<number, { stampImgs: unknown[] }>;
      };
      return { state: m.states.get(no) ?? '?', stamps: m.places.get(no)?.stampImgs.length ?? 0 };
    }, sceneNo);
  }

  /**
   * 지도 순서대로 열기 (기획안 v0.18, config map.unlock_in_order): 그 장소 앞의 챕터 1 장소를 모두
   * "깸"으로 저장에 적는다 (도장 없이) — 장면 시험이 앞 장소를 먼저 깨지 않아도 들어가게
   */
  async clearBefore(no: number): Promise<void> {
    await this.page.evaluate((n) => {
      const ids = ['ch01_s1_gate', 'ch01_s2_thorns', 'ch01_s3_wheel', 'ch01_s4_dragon'];
      const pr = (
        window as unknown as {
          __ftr: { progress(): { scenes: Record<string, { cleared: boolean; found: string[] }> } };
        }
      ).__ftr.progress();
      ids.slice(0, n - 1).forEach((id) => {
        pr.scenes[id] ??= { cleared: true, found: [] };
        pr.scenes[id].cleared = true;
      });
    }, no);
  }

  /**
   * 시작 → 지도 → 장소 탭 → 깡충깡충 → 장면 (index 0 = 1-2 가시덤불, 1 = 1-4 마녀와 용).
   * 앞 장소는 깬 것으로 적는다 (순서대로 열기). 시범은 건너뛴다 — 시범을 시험할 때는 { demos: true }
   */
  async startScene(index: number, opts: { demos?: boolean } = {}): Promise<void> {
    const no = [2, 4][index];
    if (no === undefined) throw new Error(`장면 ${index}가 없어요`);
    await this.clearBefore(no);
    await this.openMap(opts);
    await this.tapPlace(no);
    await this.page.waitForFunction(
      () => !!(window as unknown as W).__ftr.game.scene.getScene('scene')?.play,
      null,
      { timeout: WAIT_MS },
    );
  }

  /**
   * 시작 → 지도 → 장소(장면 번호) 탭 → 장면. 앞 장소는 깬 것으로 적는다 (순서대로 열기).
   * 시범은 건너뛴다 ({ demos: true }면 그대로)
   */
  async startPlace(no: number, opts: { demos?: boolean } = {}): Promise<void> {
    await this.clearBefore(no);
    await this.openMap(opts);
    await this.tapPlace(no);
    await this.page.waitForFunction(
      () => !!(window as unknown as W).__ftr.game.scene.getScene('scene')?.play,
      null,
      { timeout: WAIT_MS },
    );
  }

  /** 숫자 카드를 값으로 누른다 */
  async tapCardValue(v: number): Promise<void> {
    const pos = await this.page.evaluate((value) => {
      const pl = (window as unknown as W).__ftr.game.scene.getScene('scene')?.play?.active
        ?.plugins[0] as unknown as { cards?: { box: Pos; value: number }[] } | undefined;
      const c = pl?.cards?.find((k) => k.value === value);
      return c ? { x: c.box.x, y: c.box.y } : null;
    }, v);
    if (!pos) throw new Error(`카드 ${v}가 없어요`);
    await this.tapAt(pos.x, pos.y);
    await this.page.waitForTimeout(200);
  }

  /** 숫자 카드를 다시 고를 수 있을 때까지 (판정·연출 중엔 잠겨 있음) */
  async waitCardsReady(): Promise<void> {
    await this.page.waitForFunction(
      () => {
        const pl = (window as unknown as W).__ftr.game.scene.getScene('scene')?.play?.active
          ?.plugins[0] as unknown as { locked?: boolean; chosen?: unknown[] } | undefined;
        return !!pl && pl.locked === false && (pl.chosen?.length ?? 0) === 0;
      },
      null,
      { timeout: WAIT_MS },
    );
  }

  /** 게임 좌표 from → to 로 손가락 끌기 */
  async dragPoints(from: Pos, to: Pos): Promise<void> {
    await this.settle();
    const { mouse } = this.page;
    await mouse.move(...(await this.toScreen(from.x, from.y)));
    await mouse.down();
    await mouse.move(...(await this.toScreen(from.x - 25, from.y - 25)), { steps: 3 });
    await this.frames();
    await mouse.move(...(await this.toScreen(to.x, to.y)), { steps: 12 });
    await this.frames();
    await this.page.waitForTimeout(120);
    await mouse.up();
    await this.page.waitForTimeout(250);
  }

  /**
   * 화면이 두 번 그려질 때까지 — 크롬은 손가락(마우스) 움직임을 화면을 그릴 때마다 모아서 넘긴다.
   * GitHub 시험 컴퓨터처럼 화면이 아주 드물게 그려지면, 기다리지 않고 떼면 "뗌"이 모아 둔 "움직임"보다
   * 먼저 게임에 닿아 끌기가 누르기로 바뀐다 [추정 — CI 기록: 끈 도구가 놓인 자리에서 맨손 누르기로 처리됨]
   */
  async frames(): Promise<void> {
    await this.page.evaluate(
      () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
    );
  }

  /** 스티커 쟁반의 스티커 자리 (붙이지 않은 것만) */
  async stickerPos(id: string): Promise<Pos> {
    const pos = await this.page.evaluate((sid) => {
      const pl = (window as unknown as W).__ftr.game.scene.getScene('scene')?.play?.active
        ?.plugins[0] as unknown as
        | { stickers?: { id: string; home: Pos; placed: boolean }[] }
        | undefined;
      const s = pl?.stickers?.find((k) => k.id === sid && !k.placed);
      return s ? { ...s.home } : null;
    }, id);
    if (!pos) throw new Error(`스티커 ${id}가 쟁반에 없어요`);
    return pos;
  }

  /** 사건이 하나 생길 때까지 (조건은 브라우저 안에서) */
  async waitEvent(pred: string): Promise<void> {
    await this.page.waitForFunction(
      // biome-ignore lint/security/noGlobalEval: 시험 도우미 — 사건 조건 글자를 브라우저에서 실행
      (src) => (window as unknown as W).__ftr.log.some(eval(src) as (e: LoggedEvent) => boolean),
      pred,
      { timeout: WAIT_MS },
    );
  }

  /** 아무 물체도 없는 빈 곳 (나레이션 넘기기용) */
  async emptySpot(): Promise<Pos> {
    return this.page.evaluate(() => {
      const view = (window as unknown as W).__ftr.game.scene.getScene('scene')?.view;
      const rects = [...(view?.objects.values() ?? [])]
        .map((o) => o.data)
        .filter((d) => d.w !== undefined)
        .map((d) => ({ x: d.x ?? 0, y: d.y ?? 0, w: (d.w ?? 0) * 1.4, h: (d.h ?? 0) * 1.4 }));
      for (let y = 140; y < 1250; y += 90) {
        for (let x = 500; x < 2200; x += 90) {
          if (rects.every((r) => Math.abs(x - r.x) > r.w / 2 || Math.abs(y - r.y) > r.h / 2)) {
            return { x, y };
          }
        }
      }
      return { x: 1100, y: 140 };
    });
  }

  async step(): Promise<string | null> {
    return this.page.evaluate(
      () => (window as unknown as W).__ftr.game.scene.getScene('scene')?.play?.currentStep ?? null,
    );
  }

  /**
   * 대사를 톡톡 넘기며 그 놀이 단계가 시작될 때까지 (GitHub 시험 컴퓨터는 느려서 시간으로 잼).
   * 답 경로 시험이 흔들리지 않게 3분 좁히기와 시간·횟수로 나오는 시범(합치기·그리기)을 끈다 —
   * 시범을 시험할 때는 { demos: true }.
   */
  async untilStep(stepId: string, opts: { demos?: boolean; waitMs?: number } = {}): Promise<void> {
    const spot = await this.emptySpot();
    const deadline = Date.now() + (opts.waitMs ?? WAIT_MS);
    while (Date.now() < deadline) {
      if ((await this.step()) === stepId) {
        await this.noNarrowing();
        if (!opts.demos) await this.noTimedDemos();
        return;
      }
      await this.tapAt(spot.x, spot.y);
      await this.page.waitForTimeout(300);
    }
    throw new Error(`단계 ${stepId}가 시작되지 않았어요`);
  }

  /**
   * 이 놀이 단계에서 "3분 뒤 도구 좁히기"를 끈다. 느린 시험 컴퓨터에서는 동작 하나에 1분씩 걸려
   * 시험 도중에 3분이 지나 버리고, 흐려진 도구가 안 골라져 답 경로 시험이 흔들린다.
   * 좁히기 자체는 단위 시험(tests/unit/mission.test.ts·hints.test.ts)이 따로 확인한다.
   */
  async noNarrowing(): Promise<void> {
    await this.page.evaluate(() => {
      const play = (window as unknown as W).__ftr.game.scene.getScene('scene')?.play as unknown as {
        hints?: { clock?: { narrowed: boolean } };
      };
      if (play?.hints?.clock) play.hints.clock.narrowed = true;
    });
  }

  /**
   * 이 장면에서 시간·횟수로 나오는 시범(합치기 40초·그리기 엉뚱 2번, 기획안 v0.15)과
   * 가만히 단서(v0.18 1-1 고양이 12초마다·1-4 꼬르륵)를 끈다.
   * 느린 시험 컴퓨터에서 40초가 금방 지나 시범 연출 중에 누른 손짓이 말랑만 하고 묻히지 않게.
   * 시범 자체는 demo.spec.ts가 시험한다.
   */
  async noTimedDemos(): Promise<void> {
    await this.page.evaluate(() => {
      const play = (window as unknown as W).__ftr.game.scene.getScene('scene')?.play as unknown as {
        timedDemos?: boolean;
      };
      if (play) play.timedDemos = false;
    });
  }

  /** 고르기 미션 (v0.18): 지금 묻는 것 (mission_start 사건의 choice) */
  async missionChoice(): Promise<string> {
    const start = (await this.events()).filter((e) => e.ev === 'mission_start').at(-1);
    if (!start?.choice) throw new Error('고르기 미션이 아직 시작되지 않았어요');
    return String(start.choice);
  }

  /** 고르기 미션 판에서 고를 것을 ID로 누른다 */
  async tapChoice(id: string): Promise<void> {
    const pos = await this.page.evaluate((cid) => {
      const ov = (window as unknown as W).__ftr.game.scene.getScene('scene')?.play
        ?.overlay as unknown as {
        picks?: (Pos & { index: number })[];
        m?: { choices: { id: string }[] };
      } | null;
      const i = ov?.m?.choices.findIndex((c) => c.id === cid) ?? -1;
      const p = ov?.picks?.find((x) => x.index === i);
      return p ? { x: p.x, y: p.y } : null;
    }, id);
    if (!pos) throw new Error(`미션 판에 ${id}가 없어요`);
    await this.tapAt(pos.x, pos.y);
  }

  /** 연출이 끝날 때까지 */
  async idle(): Promise<void> {
    await this.page.waitForTimeout(200);
    await this.page.waitForFunction(
      () => !(window as unknown as W).__ftr.game.scene.getScene('scene')?.play?.isBusy,
      null,
      { timeout: WAIT_MS },
    );
  }

  async tapTool(id: string): Promise<void> {
    const pos = await this.page.evaluate((tool) => {
      const icon = (window as unknown as W).__ftr.game.scene
        .getScene('scene')
        ?.view?.toolIcon(tool);
      const m = icon?.getWorldTransformMatrix();
      return m ? { x: m.tx, y: m.ty } : null;
    }, id);
    if (!pos) throw new Error(`가방에 ${id}가 없어요`);
    await this.tapAt(pos.x, pos.y);
    await this.page.waitForTimeout(150);
  }

  /** 가방 도구 자리 (게임 좌표) */
  async toolPos(id: string): Promise<Pos> {
    const pos = await this.page.evaluate((tool) => {
      const icon = (window as unknown as W).__ftr.game.scene
        .getScene('scene')
        ?.view?.toolIcon(tool);
      const m = icon?.getWorldTransformMatrix();
      return m ? { x: m.tx, y: m.ty } : null;
    }, id);
    if (!pos) throw new Error(`가방에 ${id}가 없어요`);
    return pos;
  }

  async objPos(id: string): Promise<Pos> {
    const pos = await this.page.evaluate(
      (obj) =>
        (window as unknown as W).__ftr.game.scene.getScene('scene')?.view?.centerOf(obj) ?? null,
      id,
    );
    if (!pos) throw new Error(`물체 ${id}가 없어요`);
    return pos;
  }

  /** 가방 도구를 손가락으로 끌어다 놓기 (기획안 v0.15): to = 게임 좌표 */
  async dragTool(tool: string, to: Pos): Promise<void> {
    await this.settle();
    const from = await this.toolPos(tool);
    const { mouse } = this.page;
    await mouse.move(...(await this.toScreen(from.x, from.y)));
    await mouse.down();
    await mouse.move(...(await this.toScreen(from.x - 30, from.y)), { steps: 3 });
    // 게임이 끌기를 알아챌 때까지 (손가락을 떼기 전에 — 느린 시험 컴퓨터)
    await this.page.waitForFunction(
      (id) =>
        (
          (window as unknown as W).__ftr.game.scene.getScene('scene')?.play as unknown as {
            dragging?: { id: string } | null;
          }
        )?.dragging?.id === id,
      tool,
      { timeout: WAIT_MS },
    );
    await mouse.move(...(await this.toScreen(to.x, to.y)), { steps: 12 });
    await this.frames();
    await this.page.waitForTimeout(120);
    await mouse.up();
    await this.page.waitForTimeout(200);
  }

  async tapObj(id: string): Promise<void> {
    const pos = await this.page.evaluate(
      (obj) =>
        (window as unknown as W).__ftr.game.scene.getScene('scene')?.view?.centerOf(obj) ?? null,
      id,
    );
    if (!pos) throw new Error(`물체 ${id}가 없어요`);
    await this.tapAt(pos.x, pos.y);
  }

  async tapPot(): Promise<void> {
    const pos = await this.page.evaluate(() => {
      const s = (window as unknown as W).__ftr.game.scene.getScene('scene') as unknown as {
        view: { pot: Pos };
      };
      return { x: s.view.pot.x, y: s.view.pot.y };
    });
    await this.tapAt(pos.x, pos.y);
    await this.page.waitForTimeout(200);
  }

  /** 도구를 대상에 쓰고 연출이 끝날 때까지 */
  async use(tool: string | null, target: string): Promise<void> {
    if (tool) await this.tapTool(tool);
    await this.tapObj(target);
    await this.idle();
  }

  /** 손가락으로 선 긋기 (게임 좌표 점들) */
  async draw(points: [number, number][]): Promise<void> {
    const { mouse } = this.page;
    const [first, ...rest] = points;
    if (!first) return;
    await mouse.move(...(await this.toScreen(...first)));
    await mouse.down();
    for (const p of rest) await mouse.move(...(await this.toScreen(...p)), { steps: 6 });
    await mouse.up();
  }

  async tapCard(index: number): Promise<void> {
    const pos = await this.page.evaluate((i) => {
      const pl = (window as unknown as W).__ftr.game.scene.getScene('scene')?.play?.active
        ?.plugins[0];
      const c = pl?.cards?.[i];
      return c ? { x: c.box.x, y: c.box.y } : null;
    }, index);
    if (!pos) throw new Error(`카드 ${index}가 없어요`);
    await this.tapAt(pos.x, pos.y);
    await this.page.waitForTimeout(200);
  }

  /** 빠르게 톡톡톡 (연타) — 연타 단계가 끝나면 멈춘다 (다음 화면을 잘못 누르지 않게) */
  async mash(maxTimes: number, gapMs: number): Promise<void> {
    const stepId = await this.step();
    const spot = await this.emptySpot();
    for (let i = 0; i < maxTimes; i++) {
      if ((await this.step()) !== stepId) return;
      await this.tapAt(spot.x, spot.y);
      await this.page.waitForTimeout(gapMs);
    }
  }

  async tapStone(n: number): Promise<void> {
    const pos = await this.page.evaluate((v) => {
      const st = (window as unknown as W).__ftr.game.scene
        .getScene('scene')
        ?.play?.overlay?.stones?.find((s) => s.n === v);
      return st ? { x: st.x, y: st.y } : null;
    }, n);
    if (!pos) throw new Error(`숫자 돌 ${n}이 없어요`);
    await this.tapAt(pos.x, pos.y);
  }

  /** 지금 미션의 답 (미션 셔플 — 문제가 무작위라 mission_start 사건에서 읽음) */
  async missionAnswer(): Promise<number> {
    const start = (await this.events()).filter((e) => e.ev === 'mission_start').at(-1);
    if (!start) throw new Error('미션이 아직 시작되지 않았어요');
    return Number(start.answer);
  }

  async waitMission(): Promise<void> {
    await this.page.waitForFunction(
      () => !!(window as unknown as W).__ftr.game.scene.getScene('scene')?.play?.overlay,
      null,
      { timeout: WAIT_MS },
    );
    await this.page.waitForTimeout(400);
  }

  /** 대사를 넘기며 장면 끝 화면까지 */
  async untilEnd(): Promise<void> {
    const spot = await this.emptySpot();
    const deadline = Date.now() + WAIT_MS;
    while (Date.now() < deadline) {
      const where = await this.page.evaluate(() => {
        const s = (window as unknown as W).__ftr.game.scene;
        return s.isActive('end') ? 'end' : s.isActive('scene') ? 'scene' : 'other';
      });
      if (where === 'end') return;
      // 콕 누르기 단계(1-4 초대장)면 그 물체를, 아니면 빈 곳을 눌러 대사를 넘긴다
      const go = where === 'scene' ? await this.tapGoTarget() : null;
      if (go) await this.tapAt(go.x, go.y);
      else if (where === 'scene') await this.tapAt(spot.x, spot.y);
      await this.page.waitForTimeout(300);
    }
    throw new Error('장면 끝 화면이 나오지 않았어요');
  }

  /** 기기 저장소의 "save" 칸에 직접 넣기 (시험용 — 다음에 켤 때 읽힘) */
  async seedSave(save: unknown): Promise<void> {
    await this.page.evaluate(
      (data) =>
        new Promise<void>((resolve) => {
          const req = indexedDB.open('fairytale-rescue', 1);
          req.onsuccess = () => {
            const tx = req.result.transaction('kv', 'readwrite');
            tx.objectStore('kv').put(data, 'save');
            tx.oncomplete = () => resolve();
          };
        }),
      save,
    );
  }

  /** 지금 단계가 콕 누르기(tap_go)면 눌러야 할 물체 자리 */
  async tapGoTarget(): Promise<{ x: number; y: number } | null> {
    return this.page.evaluate(() => {
      const sc = (window as unknown as W).__ftr.game.scene.getScene('scene') as unknown as {
        play?: { active?: { data: { interactions: { type: string; target?: string }[] } } | null };
        view?: { objects: Map<string, { data: { x: number; y: number } }> };
      } | null;
      const use = sc?.play?.active?.data.interactions.find((u) => u.type === 'tap_go');
      const o = use?.target ? sc?.view?.objects.get(use.target) : undefined;
      return o ? { x: o.data.x, y: o.data.y } : null;
    });
  }

  async events(): Promise<LoggedEvent[]> {
    return this.page.evaluate(() => (window as unknown as W).__ftr.log);
  }

  /** 시도 결과 (정답·숨은·엉뚱·공통·맨손) 순서대로 */
  async attempts(): Promise<{ result: string; answer?: string }[]> {
    return (await this.events())
      .filter((e) => e.ev === 'attempt')
      .map((e) => ({ result: String(e.result), answer: e.answer as string | undefined }));
  }

  /** 실패했을 때 원인 찾기용: 지금 상태와 최근 사건 */
  async debugState(): Promise<string> {
    try {
      const state = await this.page.evaluate(() => {
        const f = (window as unknown as W).__ftr;
        const play = f.game.scene.getScene('scene')?.play;
        return {
          screens: ['start', 'scene', 'end'].filter((k) => f.game.scene.isActive(k)),
          step: play?.currentStep ?? null,
          busy: play?.isBusy ?? null,
          overlay: !!play?.overlay,
          last: f.log.slice(-20).map((e) => Object.values(e).join(' ')),
        };
      });
      return JSON.stringify({ ...state, errors: this.errors, external: this.external }, null, 1);
    } catch (e) {
      return `상태를 읽지 못했어요: ${String(e)}`;
    }
  }

  /** 시험 끝에 늘 확인: 바깥 요청 0건, 페이지 오류 0건 */
  expectClean(): void {
    expect(this.external, '바깥 주소 요청').toEqual([]);
    expect(this.errors, '페이지 오류').toEqual([]);
  }
}

/** 시험마다 Game 하나. 실패하면 마지막 상태를 로그에 남긴다 (GitHub 시험 로그에서 원인 찾기) */
export const test = base.extend<{ g: Game }>({
  g: async ({ page }, use, testInfo) => {
    const g = new Game(page);
    await use(g);
    if (testInfo.status !== testInfo.expectedStatus) {
      console.log(`[실패 시 상태] ${testInfo.title}\n${await g.debugState()}`);
    }
  },
});
