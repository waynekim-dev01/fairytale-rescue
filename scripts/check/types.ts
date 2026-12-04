import type { GameConfig } from '../../src/content/schema/config';
import type { Chapter, Fallbacks, Scene } from '../../src/content/schema/scene';
import type { Story } from '../../src/content/schema/story';
import type { LineRow } from '../../src/content/schema/tables';

/** info = 참고 (오류·경고 수에 안 셈) */
export type Level = 'error' | 'warn' | 'info';

export interface Issue {
  /** 규칙 번호 (설계안 11절), 예: "A1" */
  code: string;
  level: Level;
  /** 어디서 (장면 ID, 대사 ID, 파일 이름 등) */
  where: string;
  message: string;
  file?: string;
  fix?: string;
}

export interface ImageInfo {
  width: number;
  height: number;
  hasAlpha: boolean;
  format: string;
}

export interface AssetEntry {
  /** assets/ 안 경로, 예: "img/ch01/ch01_s2_bg.webp" */
  path: string;
  /** 파일 이름, 예: "ch01_s2_bg.webp" */
  file: string;
  /** 자산 ID = 파일 이름에서 확장자를 뺀 것, 예: "ch01_s2_bg" (rig는 "char_boogi.rig") */
  id: string;
  bytes: number;
  image?: ImageInfo;
}

export interface Located<T> {
  file: string;
  data: T;
}

export interface LicenseTable {
  header: string[];
  rows: { line: number; cellCount: number; values: Record<string, string> }[];
}

export interface LineTable {
  file: string;
  header: string[];
  rows: LineRow[];
  badRows: { line: number; cellCount: number }[];
}

/** check-content가 검사하는 저장소 전체 내용 */
export interface Project {
  config: GameConfig;
  chapters: Located<Chapter>[];
  scenes: Located<Scene>[];
  /** 이야기 (프롤로그, 설계안 6-7절) */
  stories: Located<Story>[];
  lineTables: LineTable[];
  fallbacks: Located<Fallbacks> | null;
  assets: AssetEntry[];
  licenses: LicenseTable | null;
  /** 엔진 코드 (H2 검사용) */
  sources: { file: string; text: string }[];
  /** content·config 원문 (H1 검사용) */
  rawTexts: { file: string; text: string }[];
  /** 읽다가 형식(스키마) 검사에서 걸린 것 (D5·D6) */
  loadIssues: Issue[];
}
