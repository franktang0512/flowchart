// 第四步：逐步執行流程圖，看每一步的變數與輸出
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { MAX_STEPS, type RunResult } from '../engine/decoder';
import { t, useLang } from '../i18n';
import { indexBase, isPython, moduleWord } from '../target';
import type { RunView } from '../engine/diagram';

/** 第四步的一張流程圖：主流程、一層一層執行進來的模組，最後一張是正在執行的 */
export interface RunPane {
  key: string;
  title: string;
  /** 正在執行的那一張（其他張標出「執行模組」的積木） */
  running: boolean;
  /** 畫到這張畫布上（只是畫，不能改）；回傳畫的比例 */
  draw: (canvas: HTMLCanvasElement, view: RunView) => number;
}

interface Props {
  visible: boolean;
  panes: RunPane[];
  run: RunResult | null;
  /** 流程圖沒辦法執行的原因 */
  error: string | null;
  /** 執行到一半才出錯（前面的步驟還看得到） */
  partial: boolean;
  step: number;
  onStep: (n: number) => void;
  /** 選第幾組測資（0~2） */
  which: number;
  onWhich: (n: number) => void;
  /** 學生在第二步填的測資：[輸入, 輸出, 測試重點] × 3 */
  cases: string[];
  varNames: string[];
  /** C++ 的 array、stack、queue（名稱 → 型別）：畫的時候標出頂端、最前面、最後面 */
  kinds?: Record<string, string>;
  /** 有模組時：畫布上現在是哪一張流程圖（主流程或某個模組） */
  sheetName: string;
  /** 每個模組（sheet 是第幾張流程圖）和它的參數、區域變數名稱：第四步每個模組分開列出來 */
  moduleVars: { sheet: number; name: string; names: string[] }[];
}

/** 執行到模組裡時，每一層的參數和區域變數（decoder 的 Update_output 記下來的） */
interface Frame {
  sheet: number;
  /** 第幾層（從主流程執行進來是第 1 層） */
  depth: number;
  vals: Record<string, unknown>;
}

export function RunArea({ visible, panes, run, error, partial, step, onStep, which, onWhich, cases, varNames, kinds = {}, sheetName, moduleVars }: Props) {
  useLang();
  const split = useSplit(panes, visible);
  const total = run?.totalStep ?? 0;
  const output = run?.output[step] ?? '';
  const atEnd = run != null && step == total;
  const expected = cases[which * 3 + 1];
  const correct = atEnd && output.replaceAll(/\s/g, '') == expected.replaceAll(/\s/g, '');
  const values = run?.var[step];
  // 上一步的值：清單跟它比較，才知道這一步改了哪一格
  const prevValues = step > 0 ? run?.var[step - 1] : undefined;
  type Values = Record<string, unknown>;
  // 正在執行的模組（一層一層）：每一層的參數和區域變數
  const frames = (values?.__frames ?? []) as Frame[];
  const prevFrames = (prevValues?.__frames ?? []) as Frame[];
  const running = frames[frames.length - 1];
  /**
   * 一個變數的格子（清單、二維清單畫成表格）。
   * now / before：這一步、上一步的值；kind：主流程的、模組的（參數、區域變數）、模組現在沒有在執行（沒有值）
   */
  const varBox = (name: string, now: Values | undefined, before: Values | undefined, kind: 'main' | 'module' | 'idle' = 'main') => {
    const v = now?.[name];
    const extra = kind == 'module' ? ' is_param' : kind == 'idle' ? ' is_idle' : '';
    const isRecord = (x: unknown): x is Record<string, unknown> => x != null && typeof x == 'object' && !Array.isArray(x);
    // 指標：→ #3（new 出來的第 3 筆），後面接著沿 next 走下去的樣子；nullptr
    const pointer = ptrText(v);
    const isPtrVar = kinds[name] == '指標' || kinds[name] == '指標的指標';
    if (kind != 'idle' && (pointer || (v === null && isPtrVar))) {
      // int*：→ x，後面寫 *p 現在是多少
      const ref = v && typeof v == 'object' ? (v as { __ref?: unknown }).__ref : undefined;
      const pointee = typeof ref == 'string' && !ref.startsWith('#') && now && typeof now[ref] == 'number' ? `*${name} = ${now[ref]}` : '';
      const chain = pointee || (pointer && kinds[name] != '指標的指標' ? chainText(v, now?.__heap) : '');
      return (
        <div key={name} className={'var_box' + extra}>
          <span className="var_box_name">{name}</span>
          <span className="var_box_value">
            {pointer ?? 'nullptr'}
            {chain && <span className="ptr_chain">{chain}</span>}
          </span>
        </div>
      );
    }
    const isList = Array.isArray(v);
    const isGrid = isList && v.length > 0 && Array.isArray(v[0]);
    // struct：一筆（e）或裝 struct 的 vector、array（edges）
    // （queue<Node*> 裝的是指標，不是 struct：一格一格寫 → #3）
    const isRecords = isList && v.length > 0 && isRecord(v[0]) && !ptrText(v[0]);
    const wide = isList || isRecord(v);
    return (
      <div key={name} className={'var_box' + (wide ? ' is_list' : '') + extra}>
        <span className="var_box_name">{name}</span>
        <span className={'var_box_value' + (wide ? ' is_list' : '')}>
          {kind == 'idle' ? '—'
            // map：一列一個鍵和值；set：由小到大（裝 pair 的畫成表格）
            : isRecord(v) && Array.isArray(v.__map) ? <MapValue pairs={v.__map as [unknown, unknown][]} prev={before?.[name]} />
            : isRecord(v) && Array.isArray(v.__set) ? (v.__set.length && isRecord(v.__set[0])
              ? <RecordTable rows={v.__set as Record<string, unknown>[]} prev={null} indexed kind="集合" />
              : <ListValue items={v.__set} prev={isRecord(before?.[name]) ? (before![name] as { __set?: unknown }).__set : undefined} kind="集合" />)
            : isRecord(v) ? <RecordTable rows={[v]} prev={isRecord(before?.[name]) ? [before![name]] : null} />
            : isRecords ? <RecordTable rows={v as Record<string, unknown>[]} prev={Array.isArray(before?.[name]) ? before![name] as unknown[] : null} indexed kind={kinds[name]} />
            : isGrid ? <GridValue rows={v as unknown[][]} prev={before?.[name]} />
            : isList ? <ListValue items={v} prev={before?.[name]} kind={kinds[name]} />
            // 流程圖中建立的 array 還沒建立
            : v === null && kinds[name] == '陣列' ? <span className="muted">{t('（還沒建立）', '(not made yet)')}</span>
            : String(v)}
        </span>
      </div>
    );
  };
  /** 一個模組的參數和區域變數：沒有在執行時只列名字；遞迴時每一層各一排（最多列最後三層） */
  const moduleSection = (m: Props['moduleVars'][number]) => {
    const own = frames.filter(f => f.sheet == m.sheet);
    const isRunning = running?.sheet == m.sheet;
    const status = isRunning ? t('（正在執行）', ' (running)')
      : own.length ? t('（等裡面執行的模組做完）', ' (waiting for a module it ran)')
      : t('（現在沒有在執行）', ' (not running now)');
    const empty = m.names.length == 0 && <span className="muted">{t('（沒有參數和區域變數）', '(none)')}</span>;
    return (
      <div key={m.sheet} className={'run_module_vars' + (isRunning ? ' is_running' : own.length ? '' : ' is_idle')}>
        <p className="section_label">{t(`${moduleWord()}：${m.name} 的參數和區域變數`, `${moduleWord('Module')} ${m.name}: parameters and local variables`)}<span className="run_module_status">{status}</span></p>
        {own.length == 0 && <div className="var_boxes">{m.names.map(n => varBox(n, undefined, undefined, 'idle'))}{empty}</div>}
        {own.slice(-3).map(f => {
          const before = prevFrames.find(p => p.sheet == f.sheet && p.depth == f.depth)?.vals;
          return (
            <div key={f.depth} className="run_frame">
              {own.length > 1 && <span className="run_frame_depth">{t(`第 ${f.depth} 層`, `Level ${f.depth}`)}</span>}
              <div className="var_boxes">{m.names.map(n => varBox(n, f.vals, before, 'module'))}{empty}</div>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div id="run_code_area" className="stage" style={{ display: visible ? undefined : 'none' }}>
      <div className="card canvas_card run_canvas_card">
        <div className="canvas_head">
          <h5 className="card_title" style={{ margin: 0 }}><span className="step_badge">4</span>{t('測試執行並除錯', 'Run and Check')}</h5>
          {sheetName && <span className="run_sheet">{t('現在在', 'Now in')}：{sheetName}</span>}
          <span className="muted run_readonly">{t('這裡只能看；要修改流程圖，請回到第三步。', 'View only. To change the flowchart, go back to step 3.')}</span>
        </div>
        {/* 一層一層執行進來的流程圖並排（左邊是主流程，最右邊是正在執行的）；中間的分隔線可以拖曳調整寬度 */}
        <div className="canvas_body run_split" ref={split.box}>
          {panes.map((p, k) => (
            <div key={p.key} className="run_pane_group" style={{ flex: `${split.weight(k)} 1 0` }}>
              {k > 0 && (
                <div
                  className="run_divider" role="separator" aria-orientation="vertical"
                  title={t('拖曳調整寬度', 'Drag to resize')}
                  onPointerDown={e => split.startDrag(e, k - 1)}
                />
              )}
              <div className={'run_pane' + (p.running ? '' : ' run_caller')}>
                {panes.length > 1 && <span className="run_pane_title">{p.title}</span>}
                <div className="canvas_wrap">
                  <canvas
                    ref={el => { split.canvases.current[k] = el; }}
                    onPointerDown={e => split.startPan(e, k)}
                    title={t('拖曳可以移動流程圖', 'Drag to move the flowchart')}
                  ></canvas>
                  {/* 放大縮小：一開始整張流程圖放進畫面；點比例回到整張 */}
                  <div className="zoom_controls">
                    <button title={t('縮小', 'Zoom out')} aria-label={t('縮小', 'Zoom out')} onClick={() => split.zoomBy(k, 1 / 1.25)}>－</button>
                    <button className="zoom_value" title={t('整張流程圖放進畫面', 'Fit the whole flowchart')} ref={el => { split.labels.current[k] = el; }} onClick={() => split.fit(k)}></button>
                    <button title={t('放大', 'Zoom in')} aria-label={t('放大', 'Zoom in')} onClick={() => split.zoomBy(k, 1.25)}>＋</button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="run_side">
        {error && (
          <div className="card run_error" role="alert">
            <p className="run_error_title">{partial ? t(`執行到第 ${total + 1} 步時出錯了`, `Something went wrong at step ${total + 1}`) : t('流程圖沒辦法執行', 'The flowchart cannot run')}</p>
            <p>{error}</p>
          </div>
        )}
        <div className="card">
          <div className="run_steps">
            <p id="stepCount">{t('步數：', 'Step: ')}{step}</p>
            <span className="muted">/ {total}</span>
            {run?.skipped ? (
              <span className="muted run_skipped" title={t(`步驟太多，只記錄前 ${MAX_STEPS} 步；最後一步是執行結束（或出錯）時的樣子，中間 ${run.skipped} 步沒有記錄。`, `Too many steps. Only the first ${MAX_STEPS} are kept; the last one is how it ended. ${run.skipped} steps in between are skipped.`)}>
                {t(`（中間略過 ${run.skipped} 步）`, `(${run.skipped} steps skipped)`)}
              </span>
            ) : null}
            <input
              type="range" id="stepSlider" min="0" max={total} step="1" value={step}
              onChange={e => onStep(Number(e.target.value))}
            />
            <button id="preStep" disabled={step == 0} onClick={() => onStep(step - 1)}>{t('上一步', 'Back')}</button>
            <button id="postStep" disabled={step >= total} onClick={() => onStep(step + 1)}>{t('下一步', 'Next')}</button>
          </div>
        </div>

        <div className="card">
          <p className="section_label" style={{ marginTop: 0 }}>{t('測試資料', 'Test data')}</p>
          <div className="case_picker">
            {[0, 1, 2].map(i => (
              <label key={i}>
                <input type="radio" name="which_testdata" value={i} checked={which == i} onChange={() => onWhich(i)} />
                {t('測資', 'Test ')}{i + 1}
              </label>
            ))}
          </div>
          <table id="run_case_table" className="data_table">
            <tbody>
              <tr>
                <th style={{ width: '30%' }}>{t('輸入', 'Input')}</th>
                <th style={{ width: '25%' }}>{t('輸出', 'Output')}</th>
                <th>{t('測試重點', 'What it tests')}</th>
              </tr>
              <tr>
                <td style={{ whiteSpace: 'pre-wrap' }}>{cases[which * 3]}</td>
                <td style={{ whiteSpace: 'pre-wrap' }}>{cases[which * 3 + 1]}</td>
                <td style={{ whiteSpace: 'pre-wrap' }}>{cases[which * 3 + 2]}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="card">
          {/* 主流程的變數、每個模組的參數和區域變數分開列（模組沒有在執行時只列名字） */}
          <p className="section_label" style={{ marginTop: 0 }}>{moduleVars.length ? t('主流程的變數', 'Main-flow variables') : t('變數', 'Variables')}</p>
          <div id="variableTable" className="var_boxes">
            {/* for 迴圈的計數變數只在迴圈裡面有：不在迴圈裡時不列出來 */}
            {values && varNames.filter(name => values[name] !== undefined).map(name => varBox(name, values, prevValues))}
            {values && varNames.length == 0 && <span className="muted">{t('（沒有變數）', '(none)')}</span>}
          </div>
          {values && moduleVars.map(moduleSection)}
          {/* C++ 的指標：new 出來的每一筆（地址 #1、#2…）、裡面的值、指到哪裡 */}
          {values && Array.isArray(values.__heap) && <HeapView heap={values.__heap as HeapItem[]} prev={prevValues?.__heap as HeapItem[] | undefined} />}
        </div>

        {/* 輸出放在變數下面：先看這一步變數變成什麼，再看印出了什麼 */}
        <div className="card">
          <p className="section_label" style={{ marginTop: 0 }}>{t('輸出', 'Output')}</p>
          {/* 只是給學生看的輸出畫面；最後一步跟預期輸出一樣變綠色、不一樣變紅色 */}
          <div id="output_area" className={'output_screen' + (atEnd && !error ? (correct ? ' ok' : ' bad') : '')}>{output}</div>
        </div>
      </div>
    </div>
  );
}

/**
 * 這一步改了清單的哪一格：跟上一步比，第一個不一樣的格子（添加、插入、替換、刪除都適用）。
 * 刪掉最後一項時前面都一樣，回傳最後一格；沒有改變回傳 -1。
 */
function changedIndex(items: unknown[], prev: unknown): number {
  if (!Array.isArray(prev)) return -1;
  for (let k = 0; k < items.length; k++) {
    if (k >= prev.length || items[k] !== prev[k]) return k;
  }
  return items.length < prev.length ? items.length - 1 : -1;
}

/** 二維 vector 一格的字：裝 struct 的寫成「to=2 w=7」 */
function cellText(cell: unknown): string {
  if (ptrText(cell)) return ptrText(cell)!;
  if (cell && typeof cell == 'object' && !Array.isArray(cell)) return Object.entries(cell).map(([k, v]) => `${k}=${valText(v)}`).join(' ');
  return String(cell);
}

/** 指標的值：→ #3（指到 new 出來的第 3 筆）、→ head（Node** 指到指標變數 head）、→ #3 的 next（指到第 3 筆的 next）；不是指標回傳 null */
function ptrText(v: unknown): string | null {
  if (v && typeof v == 'object' && typeof (v as { __ptr?: unknown }).__ptr == 'number') return `→ #${(v as { __ptr: number }).__ptr}`;
  if (v && typeof v == 'object' && typeof (v as { __ref?: unknown }).__ref == 'string') {
    const ref = (v as { __ref: string }).__ref;
    const field = /^#(\d+)\.(.+)$/.exec(ref);
    return field ? t(`→ #${field[1]} 的 ${field[2]}`, `→ ${field[2]} of #${field[1]}`) : `→ ${ref}`;
  }
  return null;
}
/** struct 欄位的值（指標欄位是 → #3 或 nullptr） */
const valText = (v: unknown) => ptrText(v) ?? (v === null ? 'nullptr' : String(v));

/** new 出來的一筆（decoder 的 __H）：哪一種 struct、欄位的值、已經 delete 了嗎 */
interface HeapItem {
  s: string;
  v: Record<string, unknown>;
  del: boolean;
}
const isPtrValue = (x: unknown) => x === null || (x != null && typeof x == 'object' && typeof (x as { __ptr?: unknown }).__ptr == 'number');

/** 從指標開始沿著指標欄位（例如 next）走下去：#2(3) → #1(5) → nullptr；最多 12 筆，繞回來的標出來（有兩個以上指標欄位的只寫第一筆） */
function chainText(start: unknown, heapRaw: unknown): string {
  const heap = Array.isArray(heapRaw) ? heapRaw as HeapItem[] : [];
  const parts: string[] = [];
  const seen = new Set<number>();
  let p = start as { __ptr: number } | null;
  while (p && typeof p.__ptr == 'number') {
    if (seen.has(p.__ptr)) return parts.join(' → ') + ` → #${p.__ptr}（${t('繞回來了', 'loops back')}）`;
    if (parts.length >= 12) return parts.join(' → ') + ' → …';
    seen.add(p.__ptr);
    const node = heap[p.__ptr - 1];
    if (!node) break;
    const keys = Object.keys(node.v);
    const data = keys.find(k => !isPtrValue(node.v[k]));
    parts.push(`#${p.__ptr}${node.del ? t('（已 delete）', ' (deleted)') : data ? `(${String(node.v[data])})` : ''}`);
    // 樹的節點有 left、right 兩個指標：不知道要往哪邊走，只寫指到的那一筆
    const links = keys.filter(k => isPtrValue(node.v[k]));
    if (links.length != 1) return parts.join(' → ');
    const link = links[0];
    p = node.v[link] as { __ptr: number } | null;
  }
  return parts.length ? parts.join(' → ') + ' → nullptr' : '';
}

/** 記憶體：new 出來的每一筆，一列一筆（#地址、每個欄位）；這一步改到的格子標出來，delete 掉的變淡 */
function HeapView({ heap, prev }: { heap: HeapItem[]; prev?: HeapItem[] }) {
  const fields = [...new Set(heap.flatMap(h => Object.keys(h.v)))];
  return (
    <div className="run_heap">
      <p className="section_label">{t('記憶體：用 new 建立的每一筆（#地址）', 'Memory: everything made with new (#address)')}</p>
      <span className="grid_value">
        <table>
          <thead>
            <tr><th>#</th>{fields.map(f => <th key={f}>{f}</th>)}</tr>
          </thead>
          <tbody>
            {heap.map((h, k) => (
              <tr key={k} className={h.del ? 'heap_deleted' : ''} title={h.del ? t('已經 delete 了', 'Deleted') : h.s}>
                <th>#{k + 1}{h.del ? t('（已 delete）', ' (deleted)') : ''}</th>
                {fields.map(f => {
                  const before = prev?.[k];
                  const changed = before != null && JSON.stringify(before.v[f]) !== JSON.stringify(h.v[f]);
                  return <td key={f} className={changed || before == null ? 'changed' : ''}>{f in h.v ? valText(h.v[f]) : ''}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </span>
    </div>
  );
}

/** 二維清單的值：畫成表格，上面和左邊標索引（從 0 開始）；這一步改到的格子標出來，太大可以捲動 */
function GridValue({ rows, prev }: { rows: unknown[][]; prev: unknown }) {
  const old = Array.isArray(prev) ? prev as unknown[][] : null;
  // 剛建立（大小變了）就不標；不然標出跟上一步不一樣的格子
  const sameShape = old != null && old.length == rows.length && old.every((r, i) => Array.isArray(r) && r.length == rows[i].length);
  const cols = Math.max(0, ...rows.map(r => r.length));
  return (
    <span className="grid_value">
      <table>
        <thead>
          <tr><th></th>{Array.from({ length: cols }, (_, c) => <th key={c}>{c}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((row, r) => (
            <tr key={r}>
              <th>{r}</th>
              {row.map((cell, c) => <td key={c} className={sameShape && JSON.stringify(old![r][c]) !== JSON.stringify(cell) ? 'changed' : ''}>{cellText(cell)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </span>
  );
}

/**
 * struct 的值：表格，上面是欄位名稱；indexed（vector、array 裡的 struct）時每一列一筆、左邊標索引。
 * 這一步改到的格子標出來
 */
function RecordTable({ rows: raw, prev: rawPrev, indexed = false, kind }: { rows: Record<string, unknown>[]; prev: unknown[] | null; indexed?: boolean; kind?: string }) {
  // Python 的 heapq：最小的（h[0]）放最前面
  const heap = isPython() && (kind == '優先佇列' || kind == '優先佇列小');
  const rows = heap ? raw.slice().reverse() : raw;
  const prev = heap && rawPrev ? rawPrev.slice().reverse() : rawPrev;
  /** 左邊那一欄：索引；stack 只標 top，queue 標 front、back（中間的拿不到） */
  const tag = (r: number) => {
    const last = r == rows.length - 1;
    if (heap) return r == 0 ? '[0]' : '';
    if (isPython() && kind == '佇列') return [r == 0 ? '[0]' : '', last ? '[-1]' : ''].filter(Boolean).join(' / ');
    if (kind == '堆疊' || kind == '優先佇列' || kind == '優先佇列小') return last ? 'top' : '';
    if (kind == '佇列') return [r == 0 ? 'front' : '', last ? 'back' : ''].filter(Boolean).join(' / ');
    if (kind == '集合') return '';
    return String(r);
  };
  const fields = Object.keys(rows[0] ?? {});
  const before = (r: number, f: string) => {
    const p = prev?.[r];
    return p && typeof p == 'object' ? (p as Record<string, unknown>)[f] : undefined;
  };
  return (
    <span className="grid_value">
      <table>
        <thead>
          {/* Python 的 tuple 用 t[0]、t[1] 拿，不是 first、second */}
          <tr>{indexed && <th></th>}{fields.map((f, k) => <th key={f}>{isPython() && (f == 'first' || f == 'second') ? `[${k}]` : f}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((row, r) => (
            <tr key={r}>
              {indexed && <th>{tag(r)}</th>}
              {fields.map(f => <td key={f} className={prev && prev.length == rows.length && JSON.stringify(before(r, f)) !== JSON.stringify(row[f]) ? 'changed' : ''}>{valText(row[f])}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </span>
  );
}

/** map 的值：一列一個鍵和值（由小到大）；這一步改到的值標出來 */
function MapValue({ pairs, prev }: { pairs: [unknown, unknown][]; prev: unknown }) {
  if (!pairs.length) return <span className="muted">{isPython() ? t('（空的 dict）', '(empty dict)') : t('（空的 map）', '(empty map)')}</span>;
  const old = prev && typeof prev == 'object' && Array.isArray((prev as { __map?: unknown }).__map) ? (prev as { __map: [unknown, unknown][] }).__map : null;
  const before = new Map((old ?? []).map(([k, v]) => [JSON.stringify(k), JSON.stringify(v)]));
  return (
    <span className="grid_value map_value">
      <table>
        <thead>
          <tr><th>{t('鍵', 'key')}</th><th>{t('值', 'value')}</th></tr>
        </thead>
        <tbody>
          {pairs.map(([k, v]) => (
            <tr key={JSON.stringify(k)}>
              <th>{cellText(k)}</th>
              <td className={old && before.get(JSON.stringify(k)) !== JSON.stringify(v) ? 'changed' : ''}>{cellText(v)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </span>
  );
}

/** 清單的值：一列排開，每一項標上位置（積木從 1、C++ 從 0 開始）；太長可以左右捲，改到的格子會標出來並捲到看得到的地方 */
function ListValue({ items: raw, prev: rawPrev, kind }: { items: unknown[]; prev: unknown; kind?: string }) {
  // Python 的 heapq：最小的（h[0]）放最前面
  const heap = isPython() && (kind == '優先佇列' || kind == '優先佇列小');
  const items = heap ? raw.slice().reverse() : raw;
  const prev = heap && Array.isArray(rawPrev) ? rawPrev.slice().reverse() : rawPrev;
  const scrollerRef = useRef<HTMLSpanElement>(null);
  const changedRef = useRef<HTMLSpanElement>(null);
  const changed = changedIndex(items, prev);

  useEffect(() => {
    const box = scrollerRef.current;
    const cell = changedRef.current;
    if (!box || !cell) return;
    // 只捲清單這一列（不用 scrollIntoView，才不會連整頁一起捲動）
    const left = cell.offsetLeft;
    const right = left + cell.offsetWidth;
    if (left < box.scrollLeft || right > box.scrollLeft + box.clientWidth) {
      box.scrollTo({ left: left - (box.clientWidth - cell.offsetWidth) / 2, behavior: 'smooth' });
    }
  });

  if (!items.length) return <span className="muted">{kind == '堆疊' ? t('（空的 stack）', '(empty stack)') : kind == '佇列' ? (isPython() ? t('（空的 deque）', '(empty deque)') : t('（空的 queue）', '(empty queue)'))
    : kind == '集合' ? t('（空的 set）', '(empty set)') : kind == '優先佇列' || kind == '優先佇列小' ? (isPython() ? t('（空的 heap）', '(empty heap)') : t('（空的 priority_queue）', '(empty priority_queue)')) : t('（空清單）', '(empty list)')}</span>;
  /**
   * 每一格上面的小字：清單、array 是索引；stack 只看得到頂端（top），queue 只看得到最前面（front）和最後面（back）——
   * C++ 的 stack、queue 不能用索引拿中間的東西
   */
  const tag = (k: number) => {
    const last = k == items.length - 1;
    // priority_queue 只看得到 top；set 沒有索引；Python 的 heapq 只看得到 h[0]、deque 用 q[0]、q[-1]
    if (heap) return k == 0 ? '[0]' : '';
    if (isPython() && kind == '佇列') return [k == 0 ? '[0]' : '', last ? '[-1]' : ''].filter(Boolean).join(' / ');
    if (kind == '堆疊' || kind == '優先佇列' || kind == '優先佇列小') return last ? 'top' : '';
    if (kind == '佇列') return [k == 0 ? 'front' : '', last ? 'back' : ''].filter(Boolean).join(' / ');
    if (kind == '集合') return '';
    return String(k + indexBase());
  };
  return (
    <span className={'list_value' + (kind == '堆疊' ? ' is_stack' : kind == '佇列' ? ' is_queue' : '')} ref={scrollerRef}>
      {/* queue 從左邊（front）出去、右邊（back）進來；stack 從右邊（top）進出 */}
      {kind == '佇列' && <span className="list_end" aria-hidden="true">←</span>}
      {items.map((item, k) => (
        <span key={k} ref={k == changed ? changedRef : undefined} className={'list_item' + (k == changed ? ' changed' : '') + (kind && kind != '陣列' && !tag(k) ? ' is_inner' : '')}>
          {/* 還沒放值的格子（int a[n]; 宣告後還沒放值）顯示 ? */}
          {tag(k) && <small>{tag(k)}</small>}{item === null || item === undefined ? '?' : ptrText(item) ?? String(item)}
        </span>
      ))}
      {(kind == '堆疊' || kind == '佇列') && <span className="list_end" aria-hidden="true">{kind == '堆疊' ? '⇆' : '⇠'}</span>}
    </span>
  );
}

/**
 * 並排的流程圖：每張的寬度比例（拖曳分隔線調整）、畫布、換步驟或改大小時重畫。
 * 比例記在第幾張（不是哪一個模組），跳進跳出模組時調好的寬度不會一直被重設
 */
function useSplit(panes: RunPane[], visible: boolean) {
  const box = useRef<HTMLDivElement>(null);
  const canvases = useRef<(HTMLCanvasElement | null)[]>([]);
  const [weights, setWeights] = useState<number[]>([]);
  const weight = (k: number) => weights[k] ?? 1;
  const latest = useRef(panes);
  latest.current = panes;
  /** 每張畫布的縮放、捲動位置（記在第幾張） */
  const views = useRef<RunView[]>([]);
  const view = (k: number) => (views.current[k] ??= { zoom: null, x: 0, y: 0 });
  /** 每張畫布實際畫的比例（縮放按鈕從這裡開始算） */
  const scales = useRef<number[]>([]);
  const labels = useRef<(HTMLButtonElement | null)[]>([]);
  const redrawOne = (k: number) => {
    const c = canvases.current[k], p = latest.current[k];
    if (!c || !p || c.clientWidth <= 0) return;
    const v = view(k);
    scales.current[k] = p.draw(c, v);
    c.style.cursor = 'grab';
    const label = labels.current[k];
    if (label) label.textContent = `${Math.round(scales.current[k] * 100)}%`;
  };
  const redraw = () => latest.current.forEach((_, k) => redrawOne(k));
  /** 放大縮小（30% 到 200%），畫面中間的位置不變 */
  const zoomBy = (k: number, f: number) => {
    const v = view(k), c = canvases.current[k];
    const old = scales.current[k] ?? 1;
    const z = Math.min(2, Math.max(0.3, Math.round(old * f * 100) / 100));
    if (c) {
      v.x = ((v.x + c.width / 2) * z) / old - c.width / 2;
      v.y = ((v.y + c.height / 2) * z) / old - c.height / 2;
    }
    v.zoom = z;
    redrawOne(k);
  };
  const fit = (k: number) => {
    views.current[k] = { zoom: null, x: 0, y: 0 };
    redrawOne(k);
  };
  /** 放大後拖曳畫布移動 */
  const startPan = (e: React.PointerEvent<HTMLCanvasElement>, k: number) => {
    const v = view(k);
    // 整張放進畫面時也可以拖：照現在的大小固定下來再移動
    v.zoom ??= scales.current[k] ?? 1;
    const c = e.currentTarget;
    c.setPointerCapture(e.pointerId);
    c.style.cursor = 'grabbing';
    // 畫布的像素和畫面上的 px 可能不一樣
    const ratio = c.clientWidth ? c.width / c.clientWidth : 1;
    let last = { x: e.clientX, y: e.clientY };
    const move = (ev: PointerEvent) => {
      v.x -= (ev.clientX - last.x) * ratio;
      v.y -= (ev.clientY - last.y) * ratio;
      last = { x: ev.clientX, y: ev.clientY };
      redrawOne(k);
    };
    const up = () => {
      c.removeEventListener('pointermove', move);
      c.removeEventListener('pointerup', up);
      c.removeEventListener('pointercancel', up);
      c.style.cursor = 'grab';
    };
    c.addEventListener('pointermove', move);
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
  };
  // 每次畫面更新（換步驟、換測資、拖曳寬度）都重畫
  useLayoutEffect(redraw);
  // 視窗或分隔線改變大小時重畫
  useEffect(() => {
    if (!box.current) return;
    const ro = new ResizeObserver(redraw);
    ro.observe(box.current);
    return () => ro.disconnect();
  }, []);
  useEffect(() => { if (visible) redraw(); }, [visible]);

  /** 拖曳第 k 張和第 k+1 張中間的分隔線 */
  const startDrag = (e: React.PointerEvent<HTMLDivElement>, k: number) => {
    const groups = box.current?.children;
    const a = groups?.[k] as HTMLElement | undefined, b = groups?.[k + 1] as HTMLElement | undefined;
    if (!a || !b) return;
    e.preventDefault();
    const handle = e.currentTarget;
    handle.setPointerCapture(e.pointerId);
    const x0 = e.clientX;
    const wa = a.getBoundingClientRect().width, wb = b.getBoundingClientRect().width;
    const sum = weight(k) + weight(k + 1);
    const base = [...weights];
    const move = (ev: PointerEvent) => {
      // 每張至少留 60px
      const da = Math.min(Math.max(wa + ev.clientX - x0, 60), wa + wb - 60);
      const next = [...base];
      for (let i = 0; i <= k + 1; i++) next[i] ??= 1;
      next[k] = (sum * da) / (wa + wb);
      next[k + 1] = sum - next[k];
      setWeights(next);
    };
    const up = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', up);
      handle.removeEventListener('pointercancel', up);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
    handle.addEventListener('pointercancel', up);
  };
  return { box, canvases, labels, weight, startDrag, zoomBy, fit, startPan };
}
