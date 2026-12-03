import { config } from '../app/config';
import { content } from '../app/content';

/**
 * 효과음 (설계안 8절): 동시에 최대 4개, 같은 소리는 0.08초 간격. 파일이 없으면 조용히 넘어간다
 * (프로토타입 임시 효과음은 11단계에서 만든다).
 */
const playing = new Set<HTMLAudioElement>();
const lastAt = new Map<string, number>();

export function playSfx(id: string): void {
  const a = content.assets.get(id);
  if (a?.kind !== 'sfx') return;
  const now = performance.now();
  if (now - (lastAt.get(id) ?? -1e9) < config.audio.sfx_same_gap_sec * 1000) return;
  if (playing.size >= config.audio.sfx_max_at_once) return;
  lastAt.set(id, now);
  const el = new Audio(a.url);
  el.volume = config.audio.sfx_volume;
  playing.add(el);
  const done = () => playing.delete(el);
  el.onended = done;
  el.onerror = done;
  el.play().catch(done);
}
