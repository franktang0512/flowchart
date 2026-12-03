// 檢查學生輸入的運算式，並把流程圖轉成 JavaScript 逐步執行
//
// 學生的寫法 → 產生的程式：
//   數字/文字變數        n、name            → 一般的 JavaScript 變數，存值時會檢查型別
// 清單和文字的位置：學習目標是積木時從 1 開始，C++ 時從 0 開始（執行時的 __BASE，見 target.ts）
//   清單                 成績[i]           → __at(成績, "成績", 積木編號, i)
//                       成績[i] 設為 x     → __set(成績, "成績", 積木編號, i, x)
//                       長度(成績)         → __len(...)
//                       項目編號(成績, x)   → __find(...)：x 在第幾項，找不到是 0（跟 Scratch 一樣）
//                       包含(成績, x)       → __has(...)：真/假
//                       成績 加入 x        → __push(...)：把 x 加到清單最後
//                       成績 在第 k 項插入 x → __insert(...)：k 可以是 1 到 長度+1
//                       成績 刪除第 k 項    → __remove(...)
//                       成績 刪除所有項目   → __clear(...)
//                       輸入 成績          → 把讀到的值加到清單最後
//                       輸入 成績[k]       → 把讀到的值存進第 k 項（替換，第 k 項要已經存在）
//                       輸入 成績 插入第 k 項 → 把讀到的值插到第 k 項
//   文字（從第 1 個字開始） 名字[i]、長度(名字) → 跟清單一樣用 __at、__len，但不能改其中一個字
//   判斷式               = and or not 且 或 非 → == && || !
import { t } from '../i18n';
import { getTarget, indexBase, isCode, isPython } from '../target';
import type { Diagram } from './diagram';
import { displayLinkText, displayNodeText, eofVar, parseSortKeys, sortKeyExpr, splitOutput, splitRectangle, splitTarget } from './labels';
import { charInit, cppNameProblem, elemCppType, GLOBAL_PREFIX, mapKeyCppType, mapParts, parseCall, pyTypeName, sheetId, splitArgs, type LocalVar, type ModuleInfo, type ModuleSource, type ParamInfo } from './modules';
import type { FlowNode } from './node';
import { isEnterLink, isExitLink, isWhileMode } from './loops';
import { entriesInto, exprType, fieldOf, forInit, forLoopVars, forUpdate, isFloatExpr, parseExpr, parseExprSpans, INT_PTR, isIntDeref, ptrOf, PY_CALLS, pyFor, splitFor, structOf, tupleField, type Expr, type ExprType, type VarInfo, type VarType } from './structure';
import { allStructs, fieldCppType, fieldInit, findStruct, getStructs, isPair, ptrElem, type StructField } from './structs';

/** 第三步「變數」表格整理出來的變數清單 */
export interface VarStore {
  var_list: { name: string[]; value: string[] };
  /**
   * array：清單（C++ 的 vector）和陣列（C++ 的 array，也在 fixed 裡）——都可以用 [索引]。
   * 只有學習目標是 C++ 時才有：grid 二維清單、fixed 陣列（大小固定，不能加入或刪除）、stack 堆疊、queue 佇列
   */
  type_var_list: {
    number: string[]; text: string[]; array: string[]; grid: string[]; fixed: string[]; stack: string[]; queue: string[]; record: string[];
    /** C++ 的 map、set、priority_queue（pqMin 是小的先出來的，也在 pq 裡） */
    map: string[]; set: string[]; pq: string[]; pqMin: string[];
    /** C++ 的指標 Node*、指標的指標 Node**（初始值欄是指到哪一種 struct） */
    ptr: string[]; ptr2: string[];
  };
  /** 陣列的大小（變數表填的） */
  sizes?: Record<string, string>;
  /** 大小在流程圖中建立的 array（一開始還沒有，建立之後每格都還沒放值） */
  flowSized?: string[];
  /** struct 變數每個欄位的初始值（變數名稱 → 欄位 → 值） */
  structInits?: Record<string, Record<string, string>>;
  /** 在模組裡：模組的參數（也放在 number / text 裡，算式可以用） */
  params?: string[];
  /** 參數不能存值進去（Scratch 的自訂積木參數不能改；Blockly、C++ 可以） */
  paramsReadOnly?: boolean;
  /** 在模組裡：這個模組的區域變數（只有 C++；也放在 var_list、type_var_list 裡） */
  locals?: string[];
  /** 有回傳值的模組名稱：算式裡可以寫「名稱(引數)」 */
  calls?: string[];
  /** C++：宣告成 float（小數）的數字變數、參數；其他數字是 int（整數），存值時小數會被去掉（跟 C++ 一樣） */
  floats?: string[];
  /** C++：宣告成 long long 的數字變數、參數；int 超過範圍會溢位（跟 C++ 一樣），long long 不會 */
  longs?: string[];
  /** C++：宣告成 char（一個字）的文字變數（也在 type_var_list.text 裡）；存值時要是一個字，算的時候是字的編號 */
  chars?: string[];
  /** C++：全域變數（宣告在 main 外面，模組也用得到） */
  globals?: string[];
  /**
   * C++：只有全域變數的那一份（模組裡用的就是這一份）。全域變數可以跟 main 的變數同名（不同的作用域）：
   * 這時 main 用自己的，模組用全域的，這一份的名字指的就是全域的
   */
  globalVars?: VarStore;
  /** C++：被 main 的同名變數蓋住的全域變數（main 裡看不到，模組看得到） */
  shadowed?: string[];
  /** C++：這張流程圖的 for 迴圈計數變數（例如 i；不用在變數表宣告，算式裡可以用） */
  loopVars?: string[];
}

/** 區域變數照型別分好（給下拉選單、型別檢查用） */
export function localTypes(locals: LocalVar[] = []): VarStore['type_var_list'] {
  const named = locals.filter(v => v.name.trim() != '');
  const of = (type: VarType) => named.filter(v => v.type == type).map(v => v.name.trim());
  return { number: of('數字'), text: of('文字'), array: [...of('清單'), ...of('陣列')], grid: of('二維清單'), fixed: of('陣列'), stack: of('堆疊'), queue: of('佇列'), record: of('結構'),
    map: of('對應表'), set: of('集合'), pq: [...of('優先佇列'), ...of('優先佇列小')], pqMin: of('優先佇列小'), ptr: of('指標'), ptr2: of('指標的指標') };
}

/** 變數表的每一列（名稱、型別）→ 依型別分好的名稱 */
export function typeLists(rows: { name: string; type: VarType }[]): VarStore['type_var_list'] {
  const of = (type: VarType) => rows.filter(r => r.type == type).map(r => r.name);
  return { number: of('數字'), text: of('文字'), array: [...of('清單'), ...of('陣列')], grid: of('二維清單'), fixed: of('陣列'), stack: of('堆疊'), queue: of('佇列'), record: of('結構'),
    map: of('對應表'), set: of('集合'), pq: [...of('優先佇列'), ...of('優先佇列小')], pqMin: of('優先佇列小'), ptr: of('指標'), ptr2: of('指標的指標') };
}

/** 兩組依型別分好的名稱接起來 */
export function joinTypes(a: VarStore['type_var_list'], b: VarStore['type_var_list']): VarStore['type_var_list'] {
  return {
    number: [...a.number, ...b.number], text: [...a.text, ...b.text], array: [...a.array, ...b.array], grid: [...a.grid, ...b.grid],
    fixed: [...a.fixed, ...b.fixed], stack: [...a.stack, ...b.stack], queue: [...a.queue, ...b.queue], record: [...a.record, ...b.record],
    map: [...a.map, ...b.map], set: [...a.set, ...b.set], pq: [...a.pq, ...b.pq], pqMin: [...a.pqMin, ...b.pqMin],
    ptr: [...a.ptr, ...b.ptr], ptr2: [...a.ptr2, ...b.ptr2],
  };
}

/** 每一種依型別分好的名稱都套用 f（例如把模組裡看不到的拿掉） */
export function mapTypes(a: VarStore['type_var_list'], f: (list: string[]) => string[]): VarStore['type_var_list'] {
  return { number: f(a.number), text: f(a.text), array: f(a.array), grid: f(a.grid), fixed: f(a.fixed), stack: f(a.stack), queue: f(a.queue), record: f(a.record),
    map: f(a.map), set: f(a.set), pq: f(a.pq), pqMin: f(a.pqMin), ptr: f(a.ptr), ptr2: f(a.ptr2) };
}

/**
 * C++ 容器在算式裡可以用的函式（點了對話框的按鈕就填進去，不用自己打）：
 * stack：top() 最上面那個、size()、empty()；queue：front() 最前面、back() 最後面、size()、empty()；
 * vector：size()、empty()（array 的大小是固定的，沒有這些函式）
 */
export const METHODS = {
  stack: ['top', 'size', 'empty'],
  queue: ['front', 'back', 'size', 'empty'],
  vector: ['size', 'empty'],
  // string：s.length()、s.size()、s.substr(從哪個索引, 幾個字)
  string: ['length', 'size', 'substr'],
  // map：m.count(鍵) 有沒有這個鍵（0 或 1）；set：s.count(x) 有沒有 x；priority_queue：top() 最大（或最小）的
  map: ['count', 'size', 'empty'],
  set: ['count', 'size', 'empty'],
  pq: ['top', 'size', 'empty'],
} as const;

/** 要填引數的函式：幾個到幾個 */
const METHOD_ARGS: Record<string, [number, number]> = { substr: [1, 2], count: [1, 1] };

/** 這個名稱是哪一種容器（用來決定可以用哪些函式）；不是容器回傳 null */
export function containerKind(vars: VarStore, name: string): 'stack' | 'queue' | 'vector' | 'array' | 'grid' | 'map' | 'set' | 'pq' | null {
  const ty = vars.type_var_list;
  return ty.stack.includes(name) ? 'stack' : ty.queue.includes(name) ? 'queue' : ty.fixed.includes(name) ? 'array'
    : ty.array.includes(name) ? 'vector' : ty.grid.includes(name) ? 'grid'
    : ty.map.includes(name) ? 'map' : ty.set.includes(name) ? 'set' : ty.pq.includes(name) ? 'pq' : null;
}

/** C++ 型別的名稱（給學生看的說明用），例如 stack<int> */
export function cppContainerName(vars: VarStore, name: string): string {
  const holds = vars.var_list.value[vars.var_list.name.indexOf(name)];
  if (isPython()) {
    const type: VarType = vars.type_var_list.map.includes(name) ? '對應表' : vars.type_var_list.set.includes(name) ? '集合' : vars.type_var_list.pq.includes(name) ? '優先佇列小'
      : vars.type_var_list.queue.includes(name) ? '佇列' : vars.type_var_list.grid.includes(name) ? '二維清單' : '清單';
    return pyTypeName(type, false, holds);
  }
  const elem = elemCppType(holds);
  const kind = containerKind(vars, name);
  if (kind == 'array') return `${elem} ${name}[${vars.sizes?.[name] ?? ''}]`;
  if (kind == 'grid') return `vector<vector<${elem}>>`;
  if (kind == 'map') return `map<${mapKeyCppType(holds)}, ${elem}>`;
  if (kind == 'pq') return vars.type_var_list.pqMin.includes(name) ? `priority_queue<${elem}, vector<${elem}>, greater<${elem}>>` : `priority_queue<${elem}>`;
  return `${kind ?? 'vector'}<${elem}>`;
}

/**
 * 模組裡用的變數清單：主流程的變數，再加上這個模組的參數和區域變數。
 * - 跟參數、區域變數同名的主流程變數在模組裡被蓋住（寫這個名字指的是參數或區域變數）；
 *   Scratch 可以寫「主流程的a」指主流程的 a（Scratch 本來就分得開：變數積木是主流程的，參數積木是參數）
 * - C++：主流程的變數宣告在 main 裡面，模組用不到（要用的值用參數傳進來，用回傳帶出去）
 * inModule 是 false（主流程）時照原樣
 */
export function withParams(vars: VarStore, params: ParamInfo[], locals: LocalVar[] = [], inModule = true): VarStore {
  const named = locals.filter(v => v.name.trim() != '');
  if (!inModule) return vars;
  const target = getTarget();
  const lt = localTypes(named);
  const own = new Set([...params.map(p => p.name), ...named.map(v => v.name.trim())]);
  // C++ 的模組只看得到全域變數（主流程其他的變數寫在 main 裡面）：用只有全域變數的那一份
  const base = target == 'cpp' ? vars.globalVars ?? createVarStore() : vars;
  const visible = (n: string) => !own.has(n);
  // Scratch：被蓋住的主流程變數改叫「主流程的a」
  const renamed = (n: string) => (target == 'scratch' && own.has(n) ? [GLOBAL_PREFIX + n] : []);
  const g = (list: string[]) => list.flatMap(n => (visible(n) ? [n] : renamed(n)));
  const globalNames = g(base.var_list.name);
  const valueOf = (n: string) => base.var_list.value[base.var_list.name.indexOf(n.startsWith(GLOBAL_PREFIX) ? n.slice(GLOBAL_PREFIX.length) : n)];
  // 指標參數（Node* p）：跟指標變數一樣，var_list 記它指到哪一種 struct
  const ptrParams = params.filter(p => p.type == '指標');
  return {
    var_list: {
      name: [...globalNames, ...named.map(v => v.name.trim()), ...ptrParams.map(p => p.name)],
      value: [...globalNames.map(valueOf), ...named.map(v => v.init), ...ptrParams.map(p => p.to ?? '')],
    },
    type_var_list: joinTypes(mapTypes(base.type_var_list, g), {
      ...lt,
      number: [...params.filter(p => p.type == '數字').map(p => p.name), ...lt.number],
      text: [...params.filter(p => p.type == '文字').map(p => p.name), ...lt.text],
      ptr: [...ptrParams.map(p => p.name), ...lt.ptr],
    }),
    flowSized: [...(base.flowSized ?? []).filter(n => !own.has(n)), ...named.filter(v => v.type == '陣列' && v.sizeLater).map(v => v.name.trim())],
    sizes: { ...base.sizes, ...Object.fromEntries(named.filter(v => v.type == '陣列').map(v => [v.name.trim(), v.size ?? ''])) },
    structInits: { ...base.structInits, ...Object.fromEntries(named.filter(v => v.type == '結構' && v.fieldInit).map(v => [v.name.trim(), v.fieldInit!])) },
    globals: vars.globals,
    params: params.map(p => p.name),
    paramsReadOnly: getTarget() == 'scratch',
    locals: named.map(v => v.name.trim()),
    calls: vars.calls,
    floats: [...g(base.floats ?? []), ...params.filter(p => p.type == '數字' && p.float).map(p => p.name), ...named.filter(v => v.type == '數字' && v.float).map(v => v.name.trim())],
    longs: [...g(base.longs ?? []), ...params.filter(p => p.type == '數字' && p.long).map(p => p.name), ...named.filter(v => v.type == '數字' && v.long).map(v => v.name.trim())],
    chars: [...g(base.chars ?? []), ...(target == 'cpp' ? named.filter(v => v.type == '文字' && v.char).map(v => v.name.trim()) : [])],
  };
}

export const createVarStore = (): VarStore => ({
  var_list: { name: [], value: [] },
  type_var_list: { number: [], text: [], array: [], grid: [], fixed: [], stack: [], queue: [], record: [], map: [], set: [], pq: [], pqMin: [], ptr: [], ptr2: [] },
});

/** 變數（或容器）裡裝的 struct 名稱：struct 變數、裝 struct 的 array / vector；不是的話 undefined */
export function structNameOf(vars: VarStore, name: string): string | undefined {
  const holds = vars.var_list.value[vars.var_list.name.indexOf(name)];
  return findStruct(holds) ? holds : undefined;
}

/** 第四步顯示被 main 同名變數蓋住的全域變數：「x（全域）」 */
export const shadowLabel = (name: string) => t(`${name}（全域）`, `${name} (global)`);

/** 欄位當存值的地方：「e.from」「edges[i].w」→ 前面那段和欄位名稱；不是這種寫法回傳 null */
export function splitField(str: string): { base: string; field: string } | null {
  const m = /^\s*(.+?)\s*\.\s*([^\s.[\]()]+)\s*$/s.exec(str);
  return m ? { base: m[1], field: m[2] } : null;
}

const isNumeric = (s: string) => !isNaN(parseFloat(s)) && isFinite(s as unknown as number);

/** 取清單長度的寫法：長度(成績) 或 length(成績) */
/** 算式裡可以用的清單/文字函式（名稱跟 Scratch 一樣）→ 執行時的小工具 */
const FUNCTIONS: Record<string, string> = {
  長度: '__len', length: '__len',
  項目編號: '__find', indexof: '__find',
  包含: '__has', contains: '__has',
  // C++：文字變整數、數字變文字
  stoi: '__stoi', to_string: '__tostr',
  max: '__max', min: '__min',
  // C++ 的字元
  char: '__chr', toupper: '__toupper', tolower: '__tolower', isdigit: '__isdigit', isalpha: '__isalpha', isupper: '__isupper', islower: '__islower',
};
/** Python 的函式 → 執行時的小工具 */
const PY_FUNCTIONS: Record<string, string> = {
  len: '__len', int: '__stoi', str: '__tostr', float: '__float', max: '__max', min: '__min', abs: '__abs', sum: '__sum', ord: '__ordp', chr: '__chrp', round: '__round',
};
/** 只有 C++ 才有的字元函式 */
const CHAR_FUNCS = ['char', 'toupper', 'tolower', 'isdigit', 'isalpha', 'isupper', 'islower'];
const isFunc = (name: string) => Object.prototype.hasOwnProperty.call(isPython() ? PY_CALLS : FUNCTIONS, name);
/** 要知道是哪個積木的小工具（出錯時才標得出積木） */
const HELPERS = 'len|find|has|stoi|tostr|max|min|float|abs|sum|ordp|chrp|round';
/** 第 i 個積木的程式有沒有用到上面的函式 */
const FUNC_CALL = (i: number) => new RegExp(`__(${HELPERS})_${i}\\(`);
/** Python 的字串、list、dict 可以用的函式（s.upper()、a.index(x)、d.get(k, 0)…） */
export const PY_METHODS = {
  string: ['upper', 'lower', 'strip', 'replace', 'split', 'find', 'count', 'isdigit', 'isalpha', 'isupper', 'islower', 'startswith', 'endswith'],
  list: ['index', 'count'],
  dict: ['get'],
} as const;
const PY_METHOD_NAMES = new Set<string>([...PY_METHODS.string, ...PY_METHODS.list, ...PY_METHODS.dict]);

/**
 * 二維 vector 某一列的 size()、empty()：g[u].size() → 長度(g[u])、g[u].empty() → (長度(g[u]) == 0)，
 * 執行時就跟一般的長度( ) 一樣（鄰接串列常用：g[u] 有幾個鄰居）
 */
export function rowMethods(text: string): string {
  let out = text;
  for (let guard = 0; guard < 50; guard++) {
    const m = /\]\s*\.\s*(size|empty)\s*\(\s*\)/.exec(out);
    if (!m) break;
    // 往前找配對的 [ ，再往前是名稱
    let depth = 0;
    let k = m.index;
    for (; k >= 0; k--) {
      if (out[k] == ']') depth++;
      else if (out[k] == '[' && --depth == 0) break;
    }
    const name = /([\p{L}_$][\p{L}\p{N}_$]*)\s*$/u.exec(out.slice(0, Math.max(k, 0)));
    if (k < 0 || !name) break;
    const start = k - name[0].length;
    const obj = out.slice(start, m.index + 1);
    const repl = m[1] == 'size' ? `長度(${obj})` : `(長度(${obj}) == 0)`;
    out = out.slice(0, start) + repl + out.slice(m.index + m[0].length);
  }
  return out;
}
const LOGIC_WORDS = ['and', 'or', 'not'];

export type Token = { type: 'string' | 'number' | 'name' | 'op'; text: string };

/** 把運算式切成一個一個的單位：字串、數字、名稱、符號（且、或、非 當成符號） */
export function tokenize(str: string): Token[] {
  const tokens: Token[] = [];
  // Python：// 和 ** 是一個符號
  const re = isPython()
    ? /\s+|("[^"]*"|'[^']*')|(\d+(?:\.\d+)?)|((?:(?![且或非])[\p{L}_$])(?:(?![且或非])[\p{L}\p{N}_$])*)|(\/\/|\*\*|.)/gu
    : /\s+|("[^"]*"|'[^']*')|(\d+(?:\.\d+)?)|((?:(?![且或非])[\p{L}_$])(?:(?![且或非])[\p{L}\p{N}_$])*)|(.)/gu;
  for (const m of str.matchAll(re)) {
    if (m[1]) tokens.push({ type: 'string', text: m[1] });
    else if (m[2]) tokens.push({ type: 'number', text: m[2] });
    else if (m[3]) tokens.push({ type: 'name', text: m[3] });
    else if (m[4]) tokens.push({ type: 'op', text: m[4] });
  }
  return tokens;
}

/** 「清單[第幾項]」：回傳清單名稱與中括號裡的運算式；不是這種寫法回傳 null */
function listItemTarget(str: string): { list: string; index: string } | null {
  const m = /^\s*([^\s[\]]+)\s*\[(.*)\]\s*$/.exec(str);
  return m ? { list: m[1], index: m[2] } : null;
}

/**
 * 檢查運算式裡的名稱是否都是已定義的變數（can_number 為 true 時也接受數字與 "字串"）。
 * can_number 為 false 時（要存進去的地方）只能是一個變數，或「清單[第幾項]」。
 * 不合法會跳出提示並回傳 false。
 */
export function checkVar(vars: VarStore, str: string | undefined, can_number: boolean): boolean {
  if (!str || !str.trim()) return false;
  const { type_var_list } = vars;
  const defined = (name: string) => Object.values(type_var_list).some(list => list.includes(name)) || !!vars.loopVars?.includes(name)
    || (isPython() && (name == 'True' || name == 'False'));

  if (!can_number) {
    // ::a：全域的數字、文字變數
    const scoped = scopedName(str);
    if (scoped != null) return scopedOk(vars, scoped) && checkVar(vars.globalVars!, scoped, false);
    if (vars.paramsReadOnly && vars.params?.includes(str.trim())) {
      alert(t(`「${str.trim()}」是模組的參數：Scratch 的參數只能拿來算，不能改。要存結果請用變數表裡的變數。`, `"${str.trim()}" is a parameter. In Scratch you can use it, but you cannot change it. Use a variable from the variable table instead.`));
      return false;
    }
    // 二維清單的一格：表[i][j]
    const cell = splitTarget(str);
    if (cell && cell.indexes.length == 2) {
      if (!type_var_list.grid.includes(cell.name)) {
        alert(t(`「${cell.name}」不是二維清單：只有型別是「二維清單」的變數才能用 [列][行]。`, `"${cell.name}" is not a 2D list. Only 2D list variables can use [row][column].`));
        return false;
      }
      return checkVar(vars, cell.indexes[0], true) && checkVar(vars, cell.indexes[1], true);
    }
    // struct 的欄位：e.from、edges[i].w
    const field = splitField(str);
    if (field) return fieldTargetOk(vars, field.base, field.field);
    const item = listItemTarget(str);
    if (item) {
      if (type_var_list.text.includes(item.list) && getTarget() == 'cpp') return checkVar(vars, item.index, true);
      if (type_var_list.text.includes(item.list) && isPython()) {
        alert(t(`「${item.list}」是 str（字串）：Python 的字串不能只改其中一個字。可以用切片和 + 接成新的字串，例如 ${item.list} = ${item.list}[:i] + "x" + ${item.list}[i + 1:]。`, `"${item.list}" is a str. In Python you cannot change one letter of a string. Make a new string with slices and +, like ${item.list} = ${item.list}[:i] + "x" + ${item.list}[i + 1:].`));
        return false;
      }
      if (type_var_list.text.includes(item.list)) {
        alert(t(`「${item.list}」是文字，不能只改其中一個字：可以用 + 把字接起來，存成新的文字。`, `"${item.list}" is text. You cannot change one letter. Use + to join letters into new text.`));
        return false;
      }
      if (type_var_list.map.includes(item.list)) return checkVar(vars, item.index, true);
      if (!type_var_list.array.includes(item.list)) {
        alert(t(`「${item.list}」不是清單：只有型別是「清單」的變數才能用 [第幾項]。`, `"${item.list}" is not a list. Only list variables can use [ ].`));
        return false;
      }
      return checkVar(vars, item.index, true);
    }
    const tokens = tokenize(str);
    if (tokens.length == 1 && tokens[0].type == 'name' && defined(tokens[0].text)) return true;
    alert(t(`「${str.trim()}」不是變數：請填一個在變數表裡的變數名稱。`, `"${str.trim()}" is not a variable. Write a variable name from the variable table.`));
    return false;
  }
  const tokens = tokenize(str);
  for (const [k, tk] of tokens.entries()) {
    // ::a：全域的 a
    if (tk.text == ':' && tk.type == 'op') {
      if (tokens[k + 1]?.text == ':' && tokens[k + 2]?.type == 'name') {
        if (!scopedOk(vars, tokens[k + 2].text)) return false;
      }
      else if (tokens[k - 1]?.text != ':') {
        alert(t('「:」只能寫成 ::名稱（全域的那個變數），例如 ::a。', 'Use ":" only as ::name (the global variable), like ::a.'));
        return false;
      }
      continue;
    }
    if (tokens[k - 1]?.text == ':' && tokens[k - 2]?.text == ':') continue;
    // s.top()：點後面的名稱是容器的函式；後面沒有括號的是 struct 的欄位（最後一起檢查）
    if (tk.text == '.' && tk.type == 'op') {
      if (isPython()) {
        if (!pyMethodOk(vars, tokens, k)) return false;
        continue;
      }
      if (tokens[k + 2]?.text == '(' && !methodOk(vars, tokens, k)) return false;
      continue;
    }
    // Python 的 int( )、str( )、chr( )…
    if (isPython() && tk.type == 'name' && tokens[k + 1]?.text == '(' && !defined(tk.text)) {
      if (tk.text == 'stoi' || tk.text == 'to_string') {
        alert(t(`${tk.text}( ) 是 C++ 的寫法：Python 把文字變成整數用 int( )，數字變成文字用 str( )。`, `${tk.text}( ) is C++. In Python, use int( ) to turn text into a whole number, and str( ) to turn a number into text.`));
        return false;
      }
      if (CHAR_FUNCS.includes(tk.text)) {
        alert(t(`${tk.text}( ) 是 C++ 處理字元的寫法：Python 用 c.isdigit()、c.isalpha()、c.upper()、c.lower()、ord(c)、chr(k)。`, `${tk.text}( ) is C++. In Python, use c.isdigit(), c.isalpha(), c.upper(), c.lower(), ord(c), chr(k).`));
        return false;
      }
      if (tk.text == '長度' || tk.text == 'length') {
        alert(t('Python 的長度用 len( )，例如 len(a)。', 'In Python, use len( ), like len(a).'));
        return false;
      }
    }
    // stoi、to_string 只有 C++ 有
    if ((tk.text == 'stoi' || tk.text == 'to_string') && tokens[k + 1]?.text == '(' && !isCode() && !defined(tk.text)) {
      alert(t(`${tk.text}( ) 是 C++ 的寫法：積木裡數字和文字會自己轉換，不用 ${tk.text}。`, `${tk.text}( ) is C++ only. In blocks, numbers and text convert by themselves.`));
      return false;
    }
    if ((tk.text == 'max' || tk.text == 'min') && tokens[k + 1]?.text == '(' && !isCode() && !defined(tk.text)) {
      alert(t(`${tk.text}( ) 是 C++ 的寫法：積木請用判斷或迴圈找最大、最小的值。`, `${tk.text}( ) is C++ only. In blocks, use a decision or a loop to find the largest or smallest value.`));
      return false;
    }
    if (CHAR_FUNCS.includes(tk.text) && tokens[k + 1]?.text == '(' && !isCode() && !defined(tk.text)) {
      alert(t(`${tk.text}( ) 是 C++ 處理字元的寫法，積木裡沒有。`, `${tk.text}( ) is C++ only.`));
      return false;
    }
    if (tokens[k - 1]?.text == '.' && tokens[k - 1].type == 'op') continue;
    // C++ 的指標：p->next 的 next 是欄位（最後一起檢查）；nullptr、new Node 的 Node 是 struct 的名稱
    if (getTarget() == 'cpp' && tokens[k - 1]?.text == '>' && tokens[k - 2]?.text == '-') continue;
    if (getTarget() == 'cpp' && tk.type == 'name' && ['nullptr', 'NULL', 'new'].includes(tk.text) && !defined(tk.text)) continue;
    if (getTarget() == 'cpp' && tk.type == 'name' && tokens[k - 1]?.text == 'new') {
      if (findStruct(tk.text) && !isPair(tk.text)) continue;
      alert(t(`new 後面要寫 struct 的名稱，例如 new Node；「${tk.text}」不是自己定義的 struct。`, `Write a struct name after new, like new Node. "${tk.text}" is not one of your structs.`));
      return false;
    }
    if (tk.type != 'name' || defined(tk.text) || LOGIC_WORDS.includes(tk.text) || (isPython() && tk.text == 'in') || isFunc(tk.text) || vars.calls?.includes(tk.text)) continue;
    alert(t(`「${tk.text}」沒有定義：請先在變數表新增這個變數。如果是文字，要用 "雙引號" 括起來。`, `"${tk.text}" is not a variable yet. Add it to the variable table first. For words, use "quotes".`));
    return false;
  }
  return fieldsOk(vars, parseExpr(str));
}

/** ::a：只有 C++ 的全域數字、文字變數可以這樣寫；不行時跳出提示 */
function scopedOk(vars: VarStore, name: string): boolean {
  const gv = vars.globalVars;
  if (getTarget() != 'cpp' || !gv || !gv.var_list.name.includes(name)) {
    alert(t(`「::${name}」是全域的 ${name}，可是沒有叫「${name}」的全域變數。`, `"::${name}" means the global ${name}, but there is no global variable called "${name}".`));
    return false;
  }
  if (!gv.type_var_list.number.includes(name) && !gv.type_var_list.text.includes(name)) {
    alert(t(`「::${name}」目前只能用在全域的數字、文字變數。`, `"::${name}" works only for global number and text variables for now.`));
    return false;
  }
  return true;
}

/** 寫成說明用：struct 有哪些欄位，例如 from、to、w */
const fieldList = (sname: string) => (findStruct(sname)?.fields ?? []).map(f => f.name).join(t('、', ', '));

/** 算式裡每個「.欄位」前面都要是 struct，而且有這個欄位；不行時跳出提示 */
function fieldsOk(vars: VarStore, e: Expr): boolean {
  const map = varInfoMap(vars);
  const visit = (x: Expr): boolean => {
    switch (x.t) {
      case 'field': {
        if (!visit(x.obj)) return false;
        const sname = structOf(x.obj, map);
        if (!sname) {
          alert(t(`「.${x.name}」前面要是 struct 變數，或裝 struct 的 array / vector 的一格（例如 edges[i].${x.name}）。`, `Put a struct variable, or one item of an array / vector of structs, before ".${x.name}" (like edges[i].${x.name}).`));
          return false;
        }
        if (!fieldOf(x, map)) {
          alert(t(`struct ${sname} 沒有「${x.name}」這個欄位，它的欄位有：${fieldList(sname)}。`, `The struct ${sname} has no field "${x.name}". Its fields are: ${fieldList(sname)}.`));
          return false;
        }
        return true;
      }
      case 'idx': return visit(x.obj) && visit(x.index);
      case 'method': return visit(x.obj);
      case 'call': case 'fcall': return x.args.every(visit);
      case 'bin': return visit(x.a) && visit(x.b);
      case 'not': case 'neg': return visit(x.a);
      case 'brace': return x.items.every(visit);
      // ---- C++ 的指標 ----
      case 'arrow': case 'deref': case 'addr': case 'null': case 'new':
        if (getTarget() != 'cpp') {
          alert(t('指標（->、*、&、nullptr、new）只有 C++ 可以用。', 'Pointers (->, *, &, nullptr, new) work only in C++.'));
          return false;
        }
        return ptrExprOk(x, map, visit);
      default: return true;
    }
  };
  return visit(e);
}

/** 指標的寫法對不對：-> 前面要是指到 struct 的指標、* 後面要是指標、& 後面要是指標變數或指標欄位、new 後面要是 struct；不行時跳出提示 */
/** 提示裡寫出指標是哪一個：變數就寫名稱 */
const exprSrc = (e: Expr) => (e.t == 'var' ? e.name : 'p');

function ptrExprOk(x: Expr, map: Map<string, VarInfo>, visit: (x: Expr) => boolean): boolean {
  switch (x.t) {
    case 'arrow': {
      if (!visit(x.obj)) return false;
      const p = ptrOf(x.obj, map);
      if (p && p != 'null' && p.level == 1 && p.s == INT_PTR) {
        alert(t(`「${exprSrc(x.obj)}」是 int*，指到的是一個整數，沒有欄位：要拿到那個整數請用 *${exprSrc(x.obj)}，不能用 ->。`, `"${exprSrc(x.obj)}" is an int*. It points to a whole number, which has no fields. Use *${exprSrc(x.obj)} to get the number, not ->.`));
        return false;
      }
      if (!p || p == 'null' || p.level != 1) {
        const hint = p && p != 'null' && p.level == 2 ? t('（它是指標的指標，要先用 * 拿到指標，例如 (*pp)->' + x.name + '）', ' (it is a pointer to a pointer: use * first, like (*pp)->' + x.name + ')') : '';
        alert(t(`「->${x.name}」前面要是指到 struct 的指標，例如 p->${x.name}（p 是 Node*）${hint}。`, `Put a pointer to a struct before "->${x.name}", like p->${x.name} (p is a Node*)${hint}.`));
        return false;
      }
      if (!fieldOf(x, map)) {
        alert(t(`struct ${p.s} 沒有「${x.name}」這個欄位，它的欄位有：${fieldList(p.s)}。`, `The struct ${p.s} has no field "${x.name}". Its fields are: ${fieldList(p.s)}.`));
        return false;
      }
      return true;
    }
    case 'deref': {
      if (!visit(x.a)) return false;
      const p = ptrOf(x.a, map);
      if (!p || p == 'null') {
        alert(t('「*」後面要是指標，例如 *pp（pp 是 Node**，*pp 就是它指到的那個指標）。', 'Put a pointer after "*", like *pp (pp is a Node**, and *pp is the pointer it points to).'));
        return false;
      }
      return true;
    }
    case 'addr': {
      if (!visit(x.a)) return false;
      const lvalue = x.a.t == 'var' || x.a.t == 'arrow';
      const a = ptrOf(x.a, map);
      if (lvalue && a && a != 'null' && a.level == 2) {
        alert(t(`「${exprSrc(x.a)}」已經是指標的指標了，這裡最多只到兩層（**），不能再用 &。`, `"${exprSrc(x.a)}" is already a pointer to a pointer. Two levels (**) is the most here, so you cannot use & on it.`));
        return false;
      }
      const p = ptrOf(x, map);
      if (!lvalue || !p || p == 'null') {
        alert(t('「&」後面要是 int 變數、指標變數或指標欄位：&x（x 是 int，得到 int*）、&head、&p->next（得到 Node**）。float、long long、文字變數不能用。', 'Put an int variable, a pointer variable or a pointer field after "&": &x (x is an int, you get an int*), &head, &p->next (you get a Node**). Not float, long long or text variables.'));
        return false;
      }
      return true;
    }
    case 'new': {
      if (!findStruct(x.sname) || isPair(x.sname)) {
        alert(t(`new 後面要寫 struct 的名稱，例如 new Node；「${x.sname}」不是自己定義的 struct。`, `Write a struct name after new, like new Node. "${x.sname}" is not one of your structs.`));
        return false;
      }
      return !x.init || (x.init.every(visit) && braceOk(x.sname, x.init.length, `new ${x.sname}{…}`));
    }
    default: return true;
  }
}

/** 存值到 struct 的欄位：前面要是 struct 變數或「裝 struct 的容器[索引]」，而且有這個欄位 */
function fieldTargetOk(vars: VarStore, base: string, field: string): boolean {
  // 二維 vector 的一格：g[u][k].w
  const cell = splitTarget(base);
  if (cell?.indexes.length == 2 && vars.type_var_list.grid.includes(cell.name)) {
    const sname = structNameOf(vars, cell.name);
    if (!sname) {
      alert(t(`「${cell.name}」裡面裝的不是 struct，不能用「.${field}」。`, `"${cell.name}" does not hold structs, so you cannot use ".${field}".`));
      return false;
    }
    if (!findStruct(sname)!.fields.some(f => f.name == field)) {
      alert(t(`struct ${sname} 沒有「${field}」這個欄位，它的欄位有：${fieldList(sname)}。`, `The struct ${sname} has no field "${field}". Its fields are: ${fieldList(sname)}.`));
      return false;
    }
    return checkVar(vars, cell.indexes[0], true) && checkVar(vars, cell.indexes[1], true);
  }
  const item = listItemTarget(base);
  const owner = item ? item.list : base.trim();
  const sname = structNameOf(vars, owner);
  const isRecord = vars.type_var_list.record.includes(owner);
  const isContainer = item != null && vars.type_var_list.array.includes(owner);
  if (!sname || !(isRecord || isContainer)) {
    alert(t(`「${base.trim()}.${field}」：「.${field}」前面要是 struct 變數，或裝 struct 的 array / vector 的一格（例如 edges[i].${field}）。`, `"${base.trim()}.${field}": put a struct variable, or one item of an array / vector of structs, before ".${field}".`));
    return false;
  }
  if (!findStruct(sname)!.fields.some(f => f.name == field)) {
    alert(t(`struct ${sname} 沒有「${field}」這個欄位，它的欄位有：${fieldList(sname)}。`, `The struct ${sname} has no field "${field}". Its fields are: ${fieldList(sname)}.`));
    return false;
  }
  return !item || checkVar(vars, item.index, true);
}

/** 容器可以用的函式，寫成說明用的一串，例如 s.top()、s.size()、s.empty() */
const methodList = (name: string, kind: keyof typeof METHODS) => METHODS[kind].map(m => `${name}.${m}(${METHOD_ARGS[m] ? '…' : ''})`).join(t('、', ', '));

/** 算式裡 tokens[k] 是 ( ：到配對的 ) 中間有幾個引數 */
function countArgs(tokens: Token[], k: number): number {
  let depth = 0;
  let n = 0;
  for (let j = k; j < tokens.length; j++) {
    const s = tokens[j].text;
    if (s == '(' || s == '[') depth++;
    else if (s == ')' || s == ']') {
      if (--depth == 0) return j == k + 1 ? 0 : n + 1;
    }
    else if (s == ',' && depth == 1) n++;
  }
  return n + 1;
}

/** 算式裡 tokens[k] 是一個點：前面要是容器，後面要是它有的函式再接 ( )；不行時跳出提示 */
function methodOk(vars: VarStore, tokens: Token[], k: number): boolean {
  const method = tokens[k + 1];
  // 二維 vector 的某一列：g[u].size()、g[u].empty()
  if (tokens[k - 1]?.text == ']') {
    let depth = 0;
    let j = k - 1;
    for (; j >= 0; j--) {
      if (tokens[j].text == ']') depth++;
      else if (tokens[j].text == '[' && --depth == 0) break;
    }
    const owner = tokens[j - 1];
    const oneIndex = tokens[j - 2]?.text != ']';
    if (owner?.type == 'name' && vars.type_var_list.grid.includes(owner.text) && oneIndex && (method?.text == 'size' || method?.text == 'empty') && tokens[k + 3]?.text == ')') return true;
    alert(t('「].」後面只能接二維 vector 某一列的 size() 或 empty()，例如 g[u].size()。', 'After "].", you can only use size() or empty() of one row of a 2D vector, like g[u].size().'));
    return false;
  }
  const obj = tokens[k - 1];
  const kind = obj?.type != 'name' ? null : vars.type_var_list.text.includes(obj.text) ? 'string' : containerKind(vars, obj.text);
  if (!obj || obj.type != 'name' || !kind || kind == 'grid') {
    alert(t(`「.」前面要是 vector、stack、queue、set、map、priority_queue 或 string，例如 s.top()、name.length()、m.count(k)。`, `Put a container or a string before ".", like s.top(), name.length() or m.count(k).`));
    return false;
  }
  if (kind == 'array') {
    alert(t(`「${obj.text}」是 array（陣列）：大小是固定的 ${vars.sizes?.[obj.text] ?? ''}，沒有 .${method?.text ?? ''}() 這種函式。要用第幾格請寫 ${obj.text}[索引]。`, `"${obj.text}" is an array. Its size is fixed (${vars.sizes?.[obj.text] ?? ''}), so it has no .${method?.text ?? ''}(). Use ${obj.text}[index] to get one item.`));
    return false;
  }
  const allowed: readonly string[] = METHODS[kind];
  const kindName = kind == 'pq' ? 'priority_queue' : kind;
  if (method?.type != 'name' || !allowed.includes(method.text)) {
    alert(t(`「${obj.text}」是 ${kindName}，可以用：${methodList(obj.text, kind)}。`, `"${obj.text}" is a ${kindName}. You can use: ${methodList(obj.text, kind)}.`));
    return false;
  }
  if (tokens[k + 2]?.text != '(') {
    alert(t(`${obj.text}.${method.text} 後面要加上 ( )，寫成 ${obj.text}.${method.text}()。`, `Add ( ) after ${obj.text}.${method.text}: write ${obj.text}.${method.text}().`));
    return false;
  }
  const [min, max] = METHOD_ARGS[method.text] ?? [0, 0];
  const n = countArgs(tokens, k + 2);
  if (n < min || n > max) {
    alert(method.text == 'substr'
      ? t(`${obj.text}.substr( ) 的括號裡要寫「從哪個索引開始, 取幾個字」，例如 ${obj.text}.substr(0, 3)。`, `Write ${obj.text}.substr(start, count), like ${obj.text}.substr(0, 3).`)
      : method.text == 'count'
      ? t(`${obj.text}.count( ) 的括號裡要寫一個要找的值，例如 ${obj.text}.count(x)。`, `Write one value in ${obj.text}.count( ), like ${obj.text}.count(x).`)
      : t(`${obj.text}.${method.text}() 的括號裡不用填東西。`, `${obj.text}.${method.text}() takes nothing in ( ).`));
    return false;
  }
  return true;
}

/** Python：tokens[k] 是一個點，後面要是字串、list、dict 有的函式再接 ( )；不行時跳出提示 */
function pyMethodOk(vars: VarStore, tokens: Token[], k: number): boolean {
  const method = tokens[k + 1];
  const obj = tokens[k - 1];
  const cpp: Record<string, string> = {
    size: t('Python 的長度用 len( )，例如 len(a)。', 'In Python, use len( ), like len(a).'),
    length: t('Python 的長度用 len( )，例如 len(s)。', 'In Python, use len( ), like len(s).'),
    empty: t('Python 判斷是不是空的：len(a) == 0。', 'In Python, check len(a) == 0.'),
    top: t('Python 的 list 最後一個（stack 的頂端）是 a[-1]；heapq 最小的是 h[0]。', 'In Python, the last item of a list (top of a stack) is a[-1]; the smallest of a heap is h[0].'),
    front: t('Python 的 deque 最前面的是 q[0]。', 'In Python, the front of a deque is q[0].'),
    back: t('Python 的 deque 最後面的是 q[-1]。', 'In Python, the back of a deque is q[-1].'),
    substr: t('Python 取一段文字用切片：s[開始:結束]，例如 s[0:3]。', 'In Python, use a slice: s[start:end], like s[0:3].'),
  };
  if (method?.type == 'name' && cpp[method.text]) {
    alert(t(`.${method.text}() 是 C++ 的寫法。`, `.${method.text}() is C++. `) + cpp[method.text]);
    return false;
  }
  if (method?.type != 'name' || !PY_METHOD_NAMES.has(method.text) || tokens[k + 2]?.text != '(') {
    // 前面是 tuple：用 t[0]、t[1]
    if (obj?.type == 'name' && vars.type_var_list.record.includes(obj.text)) {
      alert(t(`「${obj.text}」是 tuple：用 ${obj.text}[0]、${obj.text}[1] 拿裡面的值。`, `"${obj.text}" is a tuple. Use ${obj.text}[0] and ${obj.text}[1].`));
      return false;
    }
    alert(t(`「.」後面要接字串、list、dict 的函式再加 ( )，可以用：字串 ${PY_METHODS.string.map(m => m + '()').join('、')}；list 的 index()、count()；dict 的 get()。`,
      `After "." write a function of a string, list or dict with ( ): strings ${PY_METHODS.string.map(m => m + '()').join(', ')}; lists index(), count(); dicts get().`));
    return false;
  }
  return true;
}

/** 找出文字裡出現了哪些變數 */
export function getCodeVar(vars: VarStore, str: string): string[] {
  return vars.var_list.name.filter(name => str.includes(name));
}

/** 執行模組的積木有沒有問題：選了模組、每個參數都填了看得懂的值；不行時跳出提示 */
export function checkCall(vars: VarStore, modules: ModuleInfo[], name: string, args: string[]): boolean {
  const m = modules.find(x => x.name == name);
  if (!m) {
    alert(t('請先選一個模組。', 'Choose a module first.'));
    return false;
  }
  for (let k = 0; k < m.params.length; k++) {
    if (!args[k]?.trim()) {
      alert(t(`請填參數「${m.params[k].name}」要用的值。`, `Fill in the value for "${m.params[k].name}".`));
      return false;
    }
    if (!checkVar(vars, args[k], true)) return false;
    // 型別要對：數字參數不能放文字（例如 "haha 6767"）、清單、判斷式；文字參數不能放清單（數字可以，會變成文字）
    const p = m.params[k];
    let type: ExprType;
    try {
      type = exprType(parseExpr(args[k]), varInfoMap(vars), modules);
    }
    catch {
      continue;
    }
    const what = { str: t('文字', 'text'), char: t('文字', 'text'), list: t('清單', 'a list'), bool: t('判斷式（是或否）', 'a true/false condition'), num: t('數字', 'a number'), struct: t('一整筆 struct 資料', 'a whole struct'), ptr: t('指標', 'a pointer') }[type];
    // 指標參數：要放指到同一種 struct 的指標（例如 root、p->left）或 nullptr
    if (p.type == '指標') {
      const ptr = ptrOf(parseExpr(args[k]), varInfoMap(vars));
      if (ptr != 'null' && !(ptr && ptr.level == 1 && ptr.s == p.to)) {
        alert(t(`參數「${p.name}」是 ${p.to}*，只能放指到 ${p.to} 的指標（例如 p->left）或 nullptr，但填的「${args[k].trim()}」是${ptr ? ' ' + ptrName(ptr) : what}。`, `"${p.name}" is a ${p.to}*. Put a pointer to a ${p.to} (like p->left) or nullptr, but "${args[k].trim()}" is ${ptr ? ptrName(ptr) : what}.`));
        return false;
      }
      continue;
    }
    if ((p.type == '數字' && type != 'num') || (p.type == '文字' && (type == 'list' || type == 'struct' || type == 'ptr'))) {
      alert(t(`參數「${p.name}」是${p.type}，但填的「${args[k].trim()}」是${what}：請改成${p.type}。`, `"${p.name}" is ${p.type == '數字' ? 'a number' : 'text'}, but "${args[k].trim()}" is ${what}. Change it.`));
      return false;
    }
  }
  return true;
}

/**
 * 計算積木要存進去的值，型別要對（按「確認」時檢查）：
 * - 數字變數（C++ 的 int、float）不能存文字、清單、判斷式；文字變數不能存清單、判斷式（數字可以，會變成文字）
 * - C++ 的清單有型別：vector<int>、vector<float> 只能放數字；vector<string> 只能放文字
 *   （Scratch、Blockly 的清單什麼都能放）
 * where 是「變數」或「清單（含二維清單的一格）」
 */
export function checkValueType(vars: VarStore, modules: ModuleInfo[], target: string, value: string, where: 'var' | 'item'): boolean {
  let type: ExprType;
  try {
    type = exprType(parseExpr(value), varInfoMap(vars), modules);
  }
  catch {
    return true;
  }
  const cpp = isCode();
  const floats = vars.floats ?? [];
  const what = { str: t('文字', 'text'), char: cpp ? t('一個字（char）', 'one letter (char)') : t('文字', 'text'), list: t('清單', 'a list'), bool: t('判斷式（是或否）', 'a true/false condition'), num: t('數字', 'a number'), struct: t('一整筆 struct 資料', 'a whole struct'), ptr: t('指標', 'a pointer') }[type];
  const v = value.trim();
  // C++ 的指標：存到 p、*pp 要放同一種指標（或 nullptr）；存到 p->next、p->val 照欄位的型別
  const pt = where == 'var' && getTarget() == 'cpp' ? ptrTarget(vars, target) : null;
  if (pt && 'ptr' in pt) {
    const vp = ptrOf(parseExpr(value), varInfoMap(vars));
    if (vp == 'null') return true;
    if (!vp || vp.s != pt.ptr.s || vp.level != pt.ptr.level) {
      const fix = vp && vp.s == pt.ptr.s
        ? (vp.level == 1
          ? (/^[\p{L}_][\p{L}\p{N}_]*$/u.test(v.trim()) ? t(`要指到 ${v.trim()} 這個指標本身，請在前面加 &（&${v.trim()}）。`, ` To point to the pointer ${v.trim()} itself, put & in front (&${v.trim()}).`) : '')
          : (/^[\p{L}_][\p{L}\p{N}_]*$/u.test(v.trim()) ? t(`要拿到它指到的那個指標，請在前面加 *（*${v.trim()}）。`, ` To get the pointer it points to, put * in front (*${v.trim()}).`) : ''))
        : !vp && pt.ptr.s == INT_PTR && pt.ptr.level == 1 && type == 'num' ? t(`要指到變數 ${v.trim()}，請在前面加 &（例如 &${v.trim()}）。`, ` To point to the variable ${v.trim()}, put & in front (like &${v.trim()}).`)
        : '';
      alert(t(`「${target.trim()}」是 ${ptrName(pt.ptr)}，只能放 ${ptrName(pt.ptr)} 或 nullptr，但「${v}」是${vp ? ' ' + ptrName(vp) : what}。`, `"${target.trim()}" is a ${ptrName(pt.ptr)}. It holds a ${ptrName(pt.ptr)} or nullptr, but "${v}" is ${vp ? 'a ' + ptrName(vp) : what}.`) + fix);
      return false;
    }
    return true;
  }
  if (pt && 'field' in pt) {
    const f = pt.field;
    if ((f.type == '數字' && type != 'num') || (f.type == '文字' && type != 'str' && type != 'char' && type != 'num')) {
      alert(t(`${target.trim().startsWith('*') ? '' : '欄位'}「${target.trim()}」是 ${fieldCppType(f)}，但「${v}」是${what}，不能存進去。`, `"${target.trim()}" is ${fieldCppType(f)}, but "${v}" is ${what}. It cannot go in.`));
      return false;
    }
    return true;
  }
  // 存到 ::a：照全域 a 的型別
  const scoped = where == 'var' ? scopedName(target) : null;
  if (scoped != null && vars.globalVars) {
    const g = vars.globalVars;
    if (g.type_var_list.number.includes(scoped) && type != 'num') {
      alert(t(`全域變數「${scoped}」是數字，但「${v}」是${what}，不能存進去。`, `The global "${scoped}" holds a number, but "${v}" is ${what}. It cannot go in.`));
      return false;
    }
    if (g.type_var_list.text.includes(scoped) && (type == 'list' || type == 'bool' || type == 'struct')) {
      alert(t(`全域變數「${scoped}」是文字，但「${v}」是${what}，不能存進去。`, `The global "${scoped}" holds text, but "${v}" is ${what}. It cannot go in.`));
      return false;
    }
    return true;
  }
  // 存到 struct 的欄位：照欄位的型別
  const field = where == 'var' ? splitField(target) : null;
  if (field) {
    const f = fieldOf(parseExpr(target) as Expr & { t: 'field' }, varInfoMap(vars));
    if (f?.type == '數字' && type != 'num') {
      alert(t(`欄位「${target}」是 ${fieldCppType(f)}，但「${v}」是${what}，不能存進去。`, `"${target}" is ${fieldCppType(f)}, but "${v}" is ${what}. It cannot go in.`));
      return false;
    }
    if (f?.type == '文字' && (type == 'list' || type == 'bool' || type == 'struct')) {
      alert(t(`欄位「${target}」是 string，但「${v}」是${what}，不能存進去。`, `"${target}" is a string, but "${v}" is ${what}. It cannot go in.`));
      return false;
    }
    return true;
  }
  if (where == 'var') {
    // C++ 的 s[i]：一個字（char），放一個字或數字（字的編號）
    const letter = getTarget() == 'cpp' ? listItemTarget(target) : null;
    if (letter && vars.type_var_list.text.includes(letter.list)) {
      if (type != 'char' && type != 'num') {
        alert(t(`「${target.trim()}」是一個字（char），只能放一個字，例如 'a'（單引號），但「${v}」是${what}。`, `"${target.trim()}" is one letter (char). Put one letter like 'a' (single quotes), but "${v}" is ${what}.`));
        return false;
      }
      return true;
    }
    if (vars.type_var_list.number.includes(target) && type != 'num') {
      const kind = cpp ? (floats.includes(target) ? ' float（小數）' : ' int（整數）') : t('數字', 'a number');
      // 一個字存進數字變數：多半是想把 '7' 變成 7
      const fix = type == 'char' ? t(`要把數字的字變成數字，請寫成「${v} - '0'」。`, ` To turn a digit letter into a number, write "${v} - '0'".`) : '';
      alert(t(`變數「${target}」是${kind}，但「${v}」是${what}，不能存進去。`, `"${target}" holds ${kind}, but "${v}" is ${what}. It cannot go in.`) + fix);
      return false;
    }
    // char 變數：一個字（'a'、s[i]、char(x)）或數字（字的編號）；"a" 這種一個字的也可以
    if ((vars.chars ?? []).includes(target) && type != 'char' && type != 'num' && !(type == 'str' && /^(".?"|'.?')$/su.test(v))) {
      alert(t(`變數「${target}」是 char（一個字），只能放一個字，例如 'a'（單引號）或 s[i]，但「${v}」是${what}。`, `"${target}" is a char (one letter). Put one letter like 'a' (single quotes) or s[i], but "${v}" is ${what}.`));
      return false;
    }
    if (vars.type_var_list.text.includes(target) && (type == 'list' || type == 'bool' || type == 'struct')) {
      alert(t(`變數「${target}」是${isPython() ? ' str（文字）' : cpp ? ' string（文字）' : '文字'}，但「${v}」是${what}，不能存進去。`, `"${target}" holds text, but "${v}" is ${what}. It cannot go in.`));
      return false;
    }
    // Python：/ 算出來一定是小數，不能存進 int 變數
    if (isPython() && vars.type_var_list.number.includes(target) && !floats.includes(target) && isFloatExpr(parseExpr(value), varInfoMap(vars), modules)) {
      alert(pyFloatToInt(target, v));
      return false;
    }
    // Python：list 整個換掉，要放一個 list
    if (isPython() && (vars.type_var_list.array.includes(target) || vars.type_var_list.grid.includes(target)) && type != 'list') {
      alert(t(`「${target}」是 list，要放一個 list，例如 [1, 2, 3]，但「${v}」是${what}。`, `"${target}" is a list. Put a list in it, like [1, 2, 3], but "${v}" is ${what}.`));
      return false;
    }
    // Python：數字不能直接存進 str 變數
    if (isPython() && vars.type_var_list.text.includes(target) && type == 'num') {
      alert(t(`變數「${target}」是 str（文字），「${v}」是數字：Python 要先用 str( ) 變成文字，例如 str(${v})。`, `"${target}" is a str, but "${v}" is a number. In Python, turn it into text with str( ) first, like str(${v}).`));
      return false;
    }
    return true;
  }
  if (!cpp) return true;
  // map 的一格：看值的型別
  let holds = vars.var_list.value[vars.var_list.name.indexOf(target)];
  if (vars.type_var_list.map.includes(target)) holds = mapParts(holds).value;
  // 二維 vector 的某一列 g[u]：看 g 裡裝什麼
  const row = listItemTarget(target);
  if (row && vars.type_var_list.grid.includes(row.list)) return checkValueType(vars, modules, row.list, value, where);
  // 裝指標的容器（queue<Node*>）：要放指到同一種 struct 的指標，例如 root、p->left
  const pe = ptrElem(holds);
  if (pe) {
    let ptr: ReturnType<typeof ptrOf> = null;
    try {
      ptr = ptrOf(parseExpr(value), varInfoMap(vars));
    }
    catch {
      ptr = null;
    }
    if (ptr != 'null' && !(ptr && ptr.level == 1 && ptr.s == pe)) {
      alert(t(`「${target}」裡面裝的是 ${pe}*，要放指到 ${pe} 的指標（例如 root、p->left），但「${v}」是${ptr ? ' ' + ptrName(ptr) : what}。`, `"${target}" holds ${pe}* pointers. Put a pointer to a ${pe} in it (like root or p->left), but "${v}" is ${ptr ? ptrName(ptr) : what}.`));
      return false;
    }
    return true;
  }
  // 裝 struct 的容器：要放同一種 struct 的一整筆資料（例如 edges.push_back(e)）
  if (findStruct(holds)) {
    let sname: string | null = null;
    const parsed = parseExpr(value);
    // {a, b}：欄位要一樣多（照順序放）
    if (parsed.t == 'brace') return braceOk(holds, parsed.items.length, v);
    try {
      sname = structOf(parsed, varInfoMap(vars));
    }
    catch {
      sname = null;
    }
    if (sname != holds) {
      alert(t(`「${target}」裡面裝的是 struct ${holds}，要放一個 ${holds} 變數（例如先把欄位一個一個填好，再整個放進去），但「${v}」是${sname ? ` struct ${sname}` : what}。要改其中一個欄位，請選「替換」再選欄位。`, `"${target}" holds struct ${holds}. Put a ${holds} variable in it, but "${v}" is ${sname ? `struct ${sname}` : what}. To change one field, choose "Replace" and then the field.`));
      return false;
    }
    return true;
  }
  const elem = elemCppType(holds);
  const ok = elem == 'string' ? type == 'str' || type == 'char' : type == 'num';
  if (!ok) {
    const fix = elem == 'string' && type == 'num'
      ? t(`要放文字請加上引號，例如 "${v}"。`, `For text, add quotes, like "${v}".`)
      : t(`請改放${elem == 'string' ? '文字' : '數字'}，或到第三步把清單改成裝 ${type == 'num' ? 'int / float' : 'string'}。`, `Put ${elem == 'string' ? 'text' : 'a number'} instead, or change what the list holds (step 3).`);
    const kind = cppContainerName(vars, target);
    alert(t(`「${target}」是 ${kind}，只能放${elem == 'string' ? '文字' : '數字'}，但「${v}」是${what}。${fix}`, `"${target}" is ${kind}, so it holds ${elem == 'string' ? 'text' : 'numbers'} only, but "${v}" is ${what}. ${fix}`));
    return false;
  }
  return true;
}

/** 指標型別的名稱：Node*、Node** */
const ptrName = (p: { s: string; level: 1 | 2 }) => p.s + '*'.repeat(p.level);

/**
 * C++ 的指標：計算積木要存到的地方是哪一種——指標變數 p、*pp（存一個指標）、p->next（指標欄位）或 p->val（一般欄位）；
 * 不是這些寫法回傳 null
 */
export function ptrTarget(vars: VarStore, target: string): { ptr: { s: string; level: 1 | 2 } } | { field: StructField } | null {
  const map = varInfoMap(vars);
  const e = parseExpr(target);
  if (e.t == 'arrow') {
    const f = fieldOf(e, map);
    if (!f) return null;
    return f.type == '指標' && f.to ? { ptr: { s: f.to, level: 1 } } : { field: f };
  }
  if (e.t != 'var' && e.t != 'deref') return null;
  // *p：p 是 int*，存到它指到的那個 int
  if (isIntDeref(e, map)) return { field: { name: '', type: '數字' } };
  const p = ptrOf(e, map);
  return p && p != 'null' ? { ptr: p } : null;
}

/** 計算積木「指標」要存到的地方寫得對不對（p、p->next、p->val、*pp）；不行時跳出提示 */
export function ptrTargetOk(vars: VarStore, target: string): boolean {
  if (!target.trim()) {
    alert(t('請選要改哪一個（例如 p、p->next、*pp、*p）。', 'Choose what to change (like p, p->next, *pp, *p).'));
    return false;
  }
  if (!checkVar(vars, target, true)) return false;
  if (!ptrTarget(vars, target)) {
    alert(t(`「${target.trim()}」不能存值：要寫指標變數（例如 p）、指標指到的欄位（例如 p->next、p->val）、*pp（pp 指到的那個指標），或 *p（p 是 int*，它指到的那個 int）。`, `You cannot store into "${target.trim()}". Write a pointer variable (like p), a field through a pointer (like p->next or p->val), *pp (the pointer pp points to), or *p (the int an int* p points to).`));
    return false;
  }
  return true;
}

/** delete 後面要是 new 出來的那一筆的指標（Node*）；不行時跳出提示 */
export function ptrDeleteOk(vars: VarStore, target: string): boolean {
  if (!target.trim()) {
    alert(t('請選要還回去（delete）哪一個指標指到的那一筆。', 'Choose the pointer whose target to delete.'));
    return false;
  }
  if (!checkVar(vars, target, true)) return false;
  const p = ptrOf(parseExpr(target), varInfoMap(vars));
  if (p && p != 'null' && p.s == INT_PTR) {
    alert(t(`「${target.trim()}」是 ${ptrName(p)}，指到的是變數，不是 new 出來的，不能 delete。`, `"${target.trim()}" is an ${ptrName(p)}. It points to a variable, not something made with new, so you cannot delete it.`));
    return false;
  }
  if (!p || p == 'null' || p.level != 1) {
    alert(t(`delete 後面要是指到 new 出來那一筆的指標（例如 Node* p），「${target.trim()}」不是。`, `After delete, put a pointer to something made with new (like a Node* p). "${target.trim()}" is not one.`));
    return false;
  }
  return true;
}

/** Python：小數存進 int 變數的說明 */
export const pyFloatToInt = (target: string, v: string) => t(
  `「${target}」是 int（整數），可是「${v}」算出來是小數（float）：Python 的 / 一定算出小數，例如 6 / 2 是 3.0。要整數請用 //（例如 a // b），或用 int( ) 去掉小數；或到第三步把「${target}」改成 float。`,
  `"${target}" is an int, but "${v}" gives a decimal (float). In Python, / always gives a float: 6 / 2 is 3.0. For a whole number use // (like a // b) or int( ), or make "${target}" a float in step 3.`);

/** map 的鍵型別要對：鍵是 string 的要放文字，鍵是數字的要放數字；不行時跳出提示 */
export function checkMapKey(vars: VarStore, modules: ModuleInfo[], map: string, key: string): boolean {
  const kt = mapParts(vars.var_list.value[vars.var_list.name.indexOf(map)]).key;
  let type: ExprType;
  try {
    type = exprType(parseExpr(key), varInfoMap(vars), modules);
  }
  catch {
    return true;
  }
  const ok = kt == '文字' ? type == 'str' : type == 'num';
  if (!ok) {
    const want = kt == '文字' ? t('文字（string，要加引號，例如 "amy"）', 'text (a string in quotes, like "amy")') : t('數字', 'a number');
    alert(t(`map「${map}」的鍵要是${want}，「${key.trim()}」不是。`, `The keys of the map "${map}" must be ${want}. "${key.trim()}" is not.`));
  }
  return ok;
}

/** {a, b} 放進 pair / struct：個數要跟欄位一樣；不行時跳出提示 */
export function braceOk(sname: string, n: number, v: string): boolean {
  const s = findStruct(sname);
  if (s && s.fields.length != n) {
    alert(t(`「${v}」有 ${n} 個值，可是 ${sname} 有 ${s.fields.length} 個欄位（${s.fields.map(f => f.name).join('、')}）：照順序每個欄位放一個。`, `"${v}" has ${n} values, but ${sname} has ${s.fields.length} fields (${s.fields.map(f => f.name).join(', ')}). Put one value for each field, in order.`));
    return false;
  }
  return true;
}

/** 變數清單 → 名稱對到型別（判斷算式是數字還是文字用） */
function varInfoMap(vars: VarStore): Map<string, VarInfo> {
  const map = new Map<string, VarInfo>();
  const floats = vars.floats ?? [];
  const chars = vars.chars ?? [];
  const longs = vars.longs ?? [];
  const add = (list: string[], type: VarInfo['type']) => list.forEach(name => map.set(name, { name, type, init: vars.var_list.value[vars.var_list.name.indexOf(name)] ?? '', ...(floats.includes(name) ? { float: true } : {}), ...(type == '數字' && longs.includes(name) ? { long: true } : {}), ...(type == '文字' && chars.includes(name) ? { char: true } : {}) }));
  add(vars.type_var_list.number, '數字');
  add(vars.type_var_list.text, '文字');
  add(vars.type_var_list.array, '清單');
  add(vars.type_var_list.grid, '二維清單');
  add(vars.type_var_list.fixed, '陣列');
  add(vars.type_var_list.stack, '堆疊');
  add(vars.type_var_list.queue, '佇列');
  add(vars.type_var_list.record, '結構');
  add(vars.type_var_list.map, '對應表');
  add(vars.type_var_list.set, '集合');
  add(vars.type_var_list.pq.filter(n => !vars.type_var_list.pqMin.includes(n)), '優先佇列');
  add(vars.type_var_list.pqMin, '優先佇列小');
  add(vars.type_var_list.ptr, '指標');
  add(vars.type_var_list.ptr2, '指標的指標');
  // ::a：全域的 a（照全域變數那一份的型別）
  if (vars.globalVars) for (const [name, info] of varInfoMap(vars.globalVars)) map.set('::' + name, { ...info, name: '::' + name });
  return map;
}

/** 「::a」→ a；不是這種寫法回傳 null */
export const scopedName = (s: string) => (/^\s*::\s*[^\s:]+\s*$/.test(s) ? s.trim().slice(2).trim() : null);

/** 判斷式轉成 JavaScript：= 變 ==、and/or/not（且/或/非）變 && || !，字串裡的字不動 */
/** Python 的 and、or（不是判斷的運算式裡也可以用，例如 ok = a > 0 and b > 0） */
function pyLogic(str: string) {
  return str.split(/("[^"]*"|'[^']*')/).map((part, i) => i % 2 ? part : part.replace(/\band\b/g, '&&').replace(/\bor\b/g, '||')).join('');
}

function toCondition(str: string) {
  return str.split(/("[^"]*"|'[^']*')/).map((part, i) => i % 2 ? part : part
    .replace(/(?<![<>!=])=(?!=)/g, '==')
    .replace(/\band\b|且/g, '&&')
    .replace(/\bor\b|或/g, '||')
    .replace(/\bnot\b|非/g, '!'),
  ).join('');
}

/** 流程圖沒辦法執行的原因（給學生看的說明），node 是有問題的積木 index（可以在畫面上標出來） */
export class FlowError extends Error {
  readonly node: number | null;
  constructor(message: string, node: number | null = null) {
    super(message);
    this.node = node;
  }
}

const MAX_WALK = 10000;
function guard(counter: { n: number }) {
  if (++counter.n > MAX_WALK) throw new FlowError(t('流程圖繞成一圈出不來：如果要重複執行，請用「迴圈」積木。', 'The flowchart goes around and never stops. To repeat, use a Loop block.'));
}

/** 這段程式語法對不對（只檢查，不執行） */
function syntaxOk(code: string) {
  try {
    Function(code);
    return true;
  }
  catch (e) {
    return !(e instanceof SyntaxError);
  }
}

/** 積木在說明裡的稱呼，例如「輸入 n」（英文模式用英文的積木文字） */
const label = (node: FlowNode) => {
  const text = displayNodeText(node.text ?? '', node.figure, node.data).trim();
  return t('「' + (text || '空白的積木') + '」', '"' + (text || 'empty block') + '"');
};

/** 箭頭標籤在說明裡的寫法（英文模式顯示 Yes/No/Repeat/Done） */
const arrowName = (text: string) => displayLinkText(text);

/** 執行時錯誤訊息的範本：{name} {v} {len} {k} 會換成實際的值 */
// 位置超出範圍的說明：積木說「第 k 項」（從 1 開始），C++ 說「索引 k」（從 0 開始）。{max} 是最後一個可以用的位置
const BLOCKS_RANGE_MESSAGES = () => ({
  outOfRange: t('清單「{name}」只有 {len} 項，沒有第 {k} 項（清單從第 1 項開始）。', 'The list "{name}" has only {len} items. There is no item {k}. (Lists start at item 1.)'),
  emptyList: t('清單「{name}」是空的，沒有第 {k} 項。', 'The list "{name}" is empty. There is no item {k}.'),
  textOutOfRange: t('文字「{name}」只有 {len} 個字，沒有第 {k} 個字（從第 1 個字開始）。', 'The text "{name}" has only {len} letters. There is no letter {k}. (Start at letter 1.)'),
  emptyText: t('文字「{name}」是空的，沒有第 {k} 個字。', 'The text "{name}" is empty. There is no letter {k}.'),
  insertRange: t('清單「{name}」現在有 {len} 項，只能插在第 1 到第 {max} 項，沒有第 {k} 項（插在第 {max} 項就是加到最後）。', 'The list "{name}" has {len} items. You can insert at item 1 to item {max}. There is no item {k}.'),
});
const CPP_RANGE_MESSAGES = () => ({
  outOfRange: t('清單「{name}」有 {len} 項，索引只能是 0 到 {max}，沒有索引 {k}（C++ 的索引從 0 開始）。', 'The list "{name}" has {len} items. The index must be 0 to {max}. There is no index {k}. (In C++, the index starts at 0.)'),
  emptyList: t('清單「{name}」是空的，沒有索引 {k}。', 'The list "{name}" is empty. There is no index {k}.'),
  textOutOfRange: t('文字「{name}」有 {len} 個字，索引只能是 0 到 {max}，沒有索引 {k}（C++ 的索引從 0 開始）。', 'The text "{name}" has {len} letters. The index must be 0 to {max}. There is no index {k}. (In C++, the index starts at 0.)'),
  emptyText: t('文字「{name}」是空的，沒有索引 {k}。', 'The text "{name}" is empty. There is no index {k}.'),
  insertRange: t('清單「{name}」現在有 {len} 項，插入的索引只能是 0 到 {max}，沒有索引 {k}（插在索引 {max} 就是加到最後）。', 'The list "{name}" has {len} items. You can insert at index 0 to {max}. There is no index {k}.'),
});

const runtimeMessages = () => ({
  textToNumList: t('「{v}」是文字，不能放進清單「{name}」：它是 vector<{elem}>，只能放數字。', '"{v}" is text. It cannot go into "{name}", a vector<{elem}> that holds numbers only.'),
  numToTextList: t('{v} 是數字，不能放進清單「{name}」：它是 vector<string>，只能放文字。', '{v} is a number. It cannot go into "{name}", a vector<string> that holds text only.'),
  intDivZero: t('整數除以 0：C++ 的整數不能除以 0，請檢查除數。', 'Whole-number division by 0. In C++ an int cannot be divided by 0. Check the number you divide by.'),
  noInput: t('測資的輸入不夠：執行到「輸入 {name}」時，已經沒有資料可以讀了。', 'Not enough test input: nothing is left to read at "Input {name}".'),
  charVar: t('「{name}」是 char，只能放一個字，例如 \'a\'；「{v}」不是一個字。', '"{name}" is a char. It holds one letter, like \'a\'. "{v}" is not one letter.'),
  inputNotNum: t('測資裡的「{v}」不是數字，不能存進數字變數「{name}」。如果要存文字，請把「{name}」的型別改成文字。', '"{v}" in the test input is not a number. It cannot go into the number variable "{name}". To keep words, change the type of "{name}" to Text.'),
  listToNum: t('清單不能直接存進數字變數「{name}」。', 'A list cannot go into the number variable "{name}".'),
  textToNum: t('「{v}」是文字，不能存進數字變數「{name}」。', '"{v}" is text. It cannot go into the number variable "{name}".'),
  nanToNum: t('計算結果不是數字，不能存進數字變數「{name}」：檢查運算式裡是不是用到了文字。', 'The answer is not a number, so it cannot go into the number variable "{name}". Check if the math uses text.'),
  listToText: t('清單不能直接存進文字變數「{name}」。', 'A list cannot go into the text variable "{name}".'),
  wholeList: t('「{name}」是清單，要改其中一項請寫 {name}[第幾項]。', '"{name}" is a list. To change one item, write {name}[item number].'),
  notList: t('「{name}」不是清單也不是文字，不能用 [第幾項]。', '"{name}" is not a list or text. You cannot use [ ].'),
  ...(getTarget() == 'cpp' ? CPP_RANGE_MESSAGES() : BLOCKS_RANGE_MESSAGES()),
  textItemSet: t('「{name}」是文字，不能只改其中一個字：可以用 + 把字接起來，存成新的文字。', '"{name}" is text. You cannot change one letter. Use + to join letters into new text.'),
  notListEdit: t('「{name}」不是清單，不能加入、插入或刪除。', '"{name}" is not a list. You cannot add, insert or remove.'),
  listInList: t('不能把整個清單加進清單「{name}」，請一次加一項。', 'You cannot add a whole list to "{name}". Add one item at a time.'),
  lenNotList: t('長度( ) 的括號裡要放清單或文字。', 'Put a list or text inside length( ).'),
  findNotList: t('項目編號( ) 和 包含( ) 的括號裡，第一個要放清單或文字，例如 包含(名單, "Amy")。', 'The first thing inside indexof( ) or contains( ) must be a list or text. Example: contains(names, "Amy").'),
  countNotNum: t('迴圈的次數不是數字。', 'The loop count is not a number.'),
  tooManyLoops: t('迴圈一共跑了超過 100 萬次，可能停不下來：檢查條件迴圈的條件會不會成立、次數是不是太大。', 'The loops ran more than 1,000,000 times in all. Maybe a loop never stops. Check the loop condition and the number of times.'),
  gridEmpty: t('二維清單「{name}」還沒有建立大小：先用計算積木「建立 幾 列 幾 行」。', 'The 2D list "{name}" has no size yet. First use a Math block to make it (rows × columns).'),
  gridRow: t('二維清單「{name}」有 {len} 列，列的索引只能是 0 到 {max}，沒有索引 {k}。', 'The 2D list "{name}" has {len} rows. The row index must be 0 to {max}. There is no row {k}.'),
  gridCol: t('二維清單「{name}」每列有 {len} 行，行的索引只能是 0 到 {max}，沒有索引 {k}。', 'The 2D list "{name}" has {len} columns. The column index must be 0 to {max}. There is no column {k}.'),
  gridSize: t('二維清單「{name}」的列數和行數要是 0 以上的整數，現在是 {r} 列 {c} 行。', 'The rows and columns of "{name}" must be whole numbers 0 or more. Now it is {r} × {c}.'),
  notGrid: t('「{name}」不是二維清單，不能用 [列][行]。', '"{name}" is not a 2D list. You cannot use [row][column].'),
  stackEmpty: t('stack「{name}」是空的，不能用 {m}()：裡面要先有東西（push），可以先用 {name}.empty() 檢查是不是空的。', 'The stack "{name}" is empty, so you cannot use {m}(). Push something first, or check with {name}.empty().'),
  queueEmpty: t('queue「{name}」是空的，不能用 {m}()：裡面要先有東西（push），可以先用 {name}.empty() 檢查是不是空的。', 'The queue "{name}" is empty, so you cannot use {m}(). Push something first, or check with {name}.empty().'),
  notCreated: t('array「{name}」還沒建立大小：先用計算積木「建立」設定大小（例如先輸入 n，再建立大小 n）。', 'The array "{name}" has no size yet. First make it with a Math block (for example, input n, then make it with size n).'),
  arrTwice: t('array「{name}」已經建立過了：C++ 的 array 只能宣告一次。', 'The array "{name}" is already made. A C++ array can be declared only once.'),
  arrSize: t('array「{name}」的大小要是 1 到 100000 的整數，現在是 {n}。', 'The size of the array "{name}" must be a whole number from 1 to 100000. Now it is {n}.'),
  unsetItem: t('「{name}」的這一格還沒放值：用 int {name}[n]; 宣告的 array，每一格要先放值才能讀（C++ 裡沒放值的格子是亂碼）。', 'This item of "{name}" has no value yet. An array declared like int {name}[n]; must get a value before you read it (in C++ it would be garbage).'),
  unsetShow: t('array 裡還有格子沒放值，不能整個輸出：先把每一格都放好值。', 'Some items of the array have no value yet, so it cannot be printed. Give every item a value first.'),
  sortRange: t('排序「{name}」：要排前 {n} 個，可是只有 {len} 個（要是 0 到 {len} 的整數）。', 'Sorting "{name}": you want the first {n}, but there are only {len} (it must be a whole number from 0 to {len}).'),
  substrRange: t('「{name}」只有 {len} 個字，substr 的開始位置只能是 0 到 {len}，現在是 {k}。', '"{name}" has only {len} letters. The start of substr must be 0 to {len}. Now it is {k}.'),
  maxArgs: t('max( )、min( ) 的括號裡要放兩個以上的值（例如 max(a, b)），或一個 vector / array（例如 max(v)）。', 'Put two or more values in max( ) / min( ) (like max(a, b)), or one vector / array (like max(v)).'),
  maxEmpty: t('max( )、min( ) 裡的「{name}」是空的，沒有最大、最小的值。', 'The list in max( ) / min( ) is empty, so there is no largest or smallest value.'),
  maxStruct: t('max( )、min( ) 不能比 struct：請比某個欄位，或自己用迴圈找。', 'max( ) / min( ) cannot compare structs. Compare one field, or use a loop.'),
  setChar: t('{name} 的一格只能放一個字（char），例如 \'a\'；「{v}」不是一個字。', 'One item of {name} holds one letter (char), like \'a\'. "{v}" is not one letter.'),
  braceCount: t('「{name}」：{ } 裡有 {got} 個值，可是要 {n} 個（每個欄位一個，照順序）。', '"{name}": there are {got} values in { }, but it needs {n} (one for each field, in order).'),
  mapKeyText: t('map「{name}」的鍵是 string，{v} 是數字：要放文字（加引號）。', 'The keys of the map "{name}" are strings, but {v} is a number. Use text (in quotes).'),
  mapKeyNum: t('map「{name}」的鍵是數字，「{v}」是文字：要放數字。', 'The keys of the map "{name}" are numbers, but "{v}" is text. Use a number.'),
  pqEmpty: t('priority_queue「{name}」是空的，不能用 {m}()：裡面要先有東西（push），可以先用 {name}.empty() 檢查是不是空的。', 'The priority_queue "{name}" is empty, so you cannot use {m}(). Push something first, or check with {name}.empty().'),
  stoiBad: t('stoi( ) 要把文字變成整數，可是「{v}」開頭不是數字。', 'stoi( ) turns text into a whole number, but "{v}" does not start with a number.'),
  showStruct: t('struct 不能整筆一起輸出（C++ 的 cout 不會印 struct），請一個欄位一個欄位輸出，例如 e.from。', 'A whole struct cannot be printed (cout cannot print a struct). Print one field at a time, like e.from.'),
  fixedRange: t('array「{name}」有 {len} 格，索引只能是 0 到 {max}，沒有索引 {k}（array 的大小是固定的，不會自己變大）。', 'The array "{name}" has {len} items. The index must be 0 to {max}. There is no index {k}. (An array has a fixed size.)'),
  noReturn: t('模組「{name}」要回傳值，可是這次走到「結束」都沒有經過「回傳」：每一條路在「結束」前都要有「回傳」。', 'The module "{name}" must return a value, but it reached "End" without "Return". Every path needs a "Return" before "End".'),
  argCount: t('執行模組「{name}」時給了 {got} 個值，可是它有 {n} 個參數。', 'The module "{name}" got {got} values, but it has {n} parameters.'),
  tooDeep: t('模組一直執行自己（或互相執行）停不下來：檢查模組裡是不是在某個時候就不再執行自己。', 'A module keeps running itself and never stops. Check that it stops at some point.'),
  // C++ 的指標
  nullDeref: t('「{name}」是 nullptr（沒有指到任何東西），不能用 -> 或 * 拿它指到的東西：可以先檢查 {name} != nullptr。', '"{name}" is nullptr (it points to nothing), so you cannot use -> or * on it. Check {name} != nullptr first.'),
  useAfterDelete: t('「{name}」指到的那一筆（#{id}）已經 delete 了，不能再用。', 'What "{name}" points to (#{id}) was already deleted. You cannot use it any more.'),
  doubleDelete: t('「{name}」指到的那一筆（#{id}）已經 delete 過了，不能再 delete 一次。', 'What "{name}" points to (#{id}) was already deleted. You cannot delete it again.'),
  notPtr: t('「{name}」不是指標。', '"{name}" is not a pointer.'),
  needPtr: t('「{name}」是 {s}*，只能放指到 {s} 的指標或 nullptr。', '"{name}" is a {s}*. It holds a pointer to a {s}, or nullptr.'),
  needPtr2: t('「{name}」是 {s}**，只能放指到 {s}* 的指標（例如 &head）或 nullptr。', '"{name}" is a {s}**. It holds a pointer to a {s}* (like &head), or nullptr.'),
  tooManyNew: t('new 太多次了（超過 100000 筆）：是不是迴圈停不下來？', 'Too many new (over 100000). Does a loop never stop?'),
  showPtr: t('指標不能直接輸出（印出來的會是記憶體地址）：請輸出它指到的東西，例如 p->val，或 *p（p 是 int*）。', 'A pointer cannot be printed (you would get a memory address). Print what it points to, like p->val, or *p (p is an int*).'),
  needIntPtr: t('「{name}」是 int*，只能放 int 變數的地址（例如 &x）或 nullptr。', '"{name}" is an int*. It holds the address of an int variable (like &x), or nullptr.'),
  needIntPtr2: t('「{name}」是 int**，只能放 int* 變數的地址（例如 &p）或 nullptr。', '"{name}" is an int**. It holds the address of an int* variable (like &p), or nullptr.'),
  ...(isPython() ? PY_MESSAGES() : {}),
});

/** Python 的錯誤說明（跟 C++ 不一樣的地方；括號裡是 Python 自己會顯示的錯誤名稱） */
const PY_MESSAGES = () => ({
  outOfRange: t('list「{name}」有 {len} 項，索引只能是 0 到 {max}（或從後面數 -1 到 -{len}），沒有索引 {k}（IndexError）。', 'The list "{name}" has {len} items. The index must be 0 to {max} (or -1 to -{len} from the end). There is no index {k} (IndexError).'),
  emptyList: t('list「{name}」是空的，沒有索引 {k}（IndexError）。', 'The list "{name}" is empty. There is no index {k} (IndexError).'),
  textOutOfRange: t('字串「{name}」有 {len} 個字，索引只能是 0 到 {max}（或 -1 到 -{len}），沒有索引 {k}（IndexError）。', 'The string "{name}" has {len} letters. The index must be 0 to {max} (or -1 to -{len}). There is no index {k} (IndexError).'),
  emptyText: t('字串「{name}」是空的，沒有索引 {k}（IndexError）。', 'The string "{name}" is empty. There is no index {k} (IndexError).'),
  textToNumList: t('「{v}」是文字，不能放進「{name}」：它是 {elem}，只能放數字。', '"{v}" is text. It cannot go into "{name}", a {elem} of numbers.'),
  numToTextList: t('{v} 是數字，不能放進「{name}」：它是 list[str]，只能放文字（數字要先用 str( ) 變成文字）。', '{v} is a number. It cannot go into "{name}", a list[str] of text. Use str( ) first.'),
  intDivZero: t('除數是 0，不能除（ZeroDivisionError）：請檢查除數。', 'Division by 0 (ZeroDivisionError). Check the number you divide by.'),
  noInput: t('測資的輸入不夠：執行到「輸入 {name}」時，已經沒有下一行可以讀了（EOFError）。', 'Not enough test input: there is no next line to read at "Input {name}" (EOFError).'),
  inputNotNum: t('讀到的「{v}」不是整數，int( ) 沒辦法把它變成數字存進「{name}」（ValueError）。如果要存文字，請把「{name}」的型別改成 str。', '"{v}" is not a whole number, so int( ) cannot turn it into a number for "{name}" (ValueError). To keep text, make "{name}" a str.'),
  stackEmpty: t('list「{name}」是空的，不能 pop()（IndexError）：可以先用 len({name}) > 0 檢查。', 'The list "{name}" is empty, so you cannot pop() (IndexError). Check len({name}) > 0 first.'),
  queueEmpty: t('deque「{name}」是空的，不能 popleft()（IndexError）：可以先用 len({name}) > 0 檢查。', 'The deque "{name}" is empty, so you cannot popleft() (IndexError). Check len({name}) > 0 first.'),
  pqEmpty: t('heap「{name}」是空的，不能 heappop、也沒有 {name}[0]（IndexError）：可以先用 len({name}) > 0 檢查。', 'The heap "{name}" is empty, so there is no heappop or {name}[0] (IndexError). Check len({name}) > 0 first.'),
  maxArgs: t('max( )、min( ) 的括號裡要放兩個以上的值（例如 max(a, b)），或一個 list（例如 max(a)）。', 'Put two or more values in max( ) / min( ) (like max(a, b)), or one list (like max(a)).'),
  maxEmpty: t('max( )、min( ) 裡的 list 是空的，沒有最大、最小的值（ValueError）。', 'The list in max( ) / min( ) is empty (ValueError).'),
  maxStruct: t('max( )、min( ) 不能比 tuple：請比 t[0] 這種一個值，或自己用迴圈找。', 'max( ) / min( ) cannot compare tuples here. Compare one value like t[0], or use a loop.'),
  stoiBad: t('int( ) 要把文字變成整數，可是「{v}」不是整數的寫法（ValueError）。', 'int( ) turns text into a whole number, but "{v}" is not one (ValueError).'),
  mapKeyText: t('dict「{name}」的鍵是 str，{v} 是數字：要放文字（加引號）。', 'The keys of the dict "{name}" are str, but {v} is a number. Use text (in quotes).'),
  mapKeyNum: t('dict「{name}」的鍵是 int，「{v}」是文字：要放數字。', 'The keys of the dict "{name}" are int, but "{v}" is text. Use a number.'),
  insertRange: t('list「{name}」插入的位置不對：{k}。', 'Wrong place to insert into "{name}": {k}.'),
  sortRange: t('排序「{name}」：要排前 {n} 個，可是只有 {len} 個。', 'Sorting "{name}": you want the first {n}, but there are only {len}.'),
  pyNotInt: t('「{name}」是 int（整數），可是算出來是 {v}（小數）：Python 的 / 一定算出小數，要整數請用 //，或用 int( ) 去掉小數；或到第三步把「{name}」改成 float。', '"{name}" is an int, but the answer is {v} (a decimal). In Python, / always gives a float. For a whole number use // or int( ), or make "{name}" a float in step 3.'),
  pyRangeInt: t('range( ) 裡要放整數，可是 {v} 是小數（TypeError）：請用 // 或 int( )。', 'range( ) needs whole numbers, but {v} is a decimal (TypeError). Use // or int( ).'),
  pyRangeStep: t('range( ) 的第三個值（間隔）不能是 0（ValueError）。', 'The step (third value) of range( ) cannot be 0 (ValueError).'),
  pyKeyError: t('dict「{name}」沒有「{v}」這個鍵（KeyError）：可以先用「{v} in {name}」檢查，或用 {name}.get({v}, 0) 在沒有時拿到 0。', 'The dict "{name}" has no key {v} (KeyError). Check with "{v} in {name}" first, or use {name}.get({v}, 0) to get 0 when it is missing.'),
  pyOneValue: t('讀到的這一行「{v}」有好幾個值，可是「{name}」只能存一個：一行有好幾個值時，請用「輸入 a, b」一次讀好幾個，或讀進 list。', 'The line "{v}" has more than one value, but "{name}" holds one. For a line with many values, use "Input a, b" or read it into a list.'),
  pyLineCount: t('讀到的這一行「{v}」有 {got} 個值，可是「輸入 {name}」要讀 {n} 個（ValueError）。', 'The line "{v}" has {got} values, but "Input {name}" reads {n} (ValueError).'),
  pyFloatBad: t('讀到的「{v}」不是數字，float( ) 沒辦法把它變成數字（ValueError）。', '"{v}" is not a number, so float( ) cannot turn it into one (ValueError).'),
  pyNotInList: t('{v} 不在 list 裡，不能用 index( ) 找（ValueError）：可以先用「{v} in 清單」檢查。', '{v} is not in the list, so index( ) cannot find it (ValueError). Check with "in" first.'),
  pyNoMethod: t('{m}( ) 不能用在這裡：字串才有 upper()、split() 這些，list 才有 index()、count()，dict 才有 get()。', '{m}( ) cannot be used here: strings have upper(), split()..., lists have index(), count(), dicts have get().'),
  pyInType: t('「in」的右邊要是 list、字串、set、dict 或 deque（TypeError）。', 'The right side of "in" must be a list, string, set, dict or deque (TypeError).'),
  pyStrIn: t('「in」的右邊是字串時，左邊也要是字串（TypeError），例如 "a" in s。', 'When the right side of "in" is a string, the left side must be a string too (TypeError), like "a" in s.'),
  pyOrd: t('ord( ) 的括號裡要放一個字，例如 ord("a")（TypeError）。', 'Put one letter in ord( ), like ord("a") (TypeError).'),
  pyTypeCmp: t('文字和數字不能比大小（TypeError）：數字的文字要先用 int( ) 變成數字。', 'Text and numbers cannot be compared (TypeError). Use int( ) to turn text into a number first.'),
  pyIterHeap: t('heap 不能用 for 一個一個看（順序不是由小到大）：要由小到大請用 heappop 一個一個拿出來。', 'Do not loop over a heap with for (it is not in order). Use heappop to take them out from small to large.'),
  pyIterType: t('for … in 後面要放 list、字串、set、dict 或 deque。', 'After for … in, put a list, string, set, dict or deque.'),
  pyBig: t('數字太大了（超過大約 9×10¹⁵）：網頁裡算不準，真的 Python 可以算。請改用比較小的測資，或用真的 Python 執行。', 'The number is too big (over about 9×10¹⁵). The web page cannot compute it exactly, but real Python can. Use smaller test data, or run it with real Python.'),
  pyListType: t('「{name}」是 list，要放一個 list，例如 [1, 2, 3]。', '"{name}" is a list. Put a list in it, like [1, 2, 3].'),
  pyGridType: t('「{name}」是二維 list，要放 list 裡面放 list，例如 [[1, 2], [3, 4]]。', '"{name}" is a 2D list. Put lists in a list, like [[1, 2], [3, 4]].'),
  pyListAssign: t('「{name}」是 list，要整個換掉時，右邊也要是 list（例如 s.split()）。', '"{name}" is a list. To replace the whole list, the right side must be a list too (like s.split()).'),
});

// 執行時用到的小工具：存值時檢查型別、清單的位置從 __BASE 開始（積木 1、C++ 0）。錯誤會標出是哪個積木（i）
const runtime = () => `
var __M = ${JSON.stringify(runtimeMessages())};
var __BASE = ${indexBase()};
var __PY = ${isPython()};
var __CPP = ${getTarget() == 'cpp'};
function __err(key, i, vars) {
  var m = __M[key];
  for (var k in vars) m = m.split('{' + k + '}').join(vars[k]);
  throw new __FlowError(m, i);
}
function __isNum(v) { return typeof v == 'number' && isFinite(v); }
function __read(input, i, name) {
  if (!input.length) __err('noInput', i, { name: name });
  return input.shift();
}
function __inNum(input, i, name) {
  // C++ 的 cin >> a：只讀前面是數字的部分，後面的留給下一次讀（3+5 讀成 3，剩下 +5）
  if (__CPP && input.length && !(input[0].trim() != '' && isFinite(input[0]))) {
    var m = /^[+-]?(\\d+\\.?\\d*|\\.\\d+)/.exec(input[0]);
    if (m) { input[0] = input[0].slice(m[0].length); return Number(m[0]); }
  }
  var v = __read(input, i, name);
  if (!(v.trim() != '' && isFinite(v))) __err('inputNotNum', i, { v: v, name: name });
  return Number(v);
}
function __inText(input, i, name) { return __read(input, i, name); }
// C++ 的 cin >> c（char）：跳過空白，只拿一個字；同一段剩下的留給下一次讀（3+5 可以讀成 int、char、int）
function __inChar(input, i, name) {
  if (!input.length) __err('noInput', i, { name: name });
  var w = input[0], c = w.charAt(0);
  if (w.length > 1) input[0] = w.slice(1); else input.shift();
  return c;
}
// 存進 char 變數：一個字，或數字（字的編號，跟 C++ 的 char c = 65 一樣）
function __char(v, i, name) {
  if (Array.isArray(v) || (typeof v == 'string' && v.length != 1)) __err('charVar', i, { name: name, v: Array.isArray(v) ? '' : v });
  return __chr(v);
}
function __inList(input, i, name) {
  var v = __read(input, i, name);
  return (v.trim() != '' && isFinite(v)) ? Number(v) : v;
}
function __num(v, i, name) {
  if (Array.isArray(v)) __err('listToNum', i, { name: name });
  if (typeof v == 'string') __err('textToNum', i, { v: v, name: name });
  if (!__isNum(v)) __err('nanToNum', i, { name: name });
  return v;
}
function __idiv(a, b, i) {
  if (b == 0) __err('intDivZero', i, {});
  return Math.trunc(a / b);
}
// C++ 的 int 只有 32 位元：超過 2147483647 會溢位變成負的（| 0 就是這樣繞回去）；long long 不會
function __int(v, i, name) { return Math.trunc(__num(v, i, name)) | 0; }
function __long(v, i, name) { return Math.trunc(__num(v, i, name)); }
function __listItem(v, i, name, elem) {
  // Python：int 的 list 不能放小數（不會自己去掉小數）
  if (__PY && elem == 'int' && typeof v == 'number' && !Number.isInteger(v)) __err('pyNotInt', i, { name: name, v: __pyrepr(v, true) });
  if (__PY && elem == 'int' && typeof v == 'number' && !Number.isSafeInteger(v)) __err('pyBig', i, {});
  if (elem == 'string') {
    if (typeof v != 'string') __err('numToTextList', i, { v: v, name: name });
    return v;
  }
  if (typeof v == 'string') __err('textToNumList', i, { v: v, name: name, elem: __PY ? (elem == 'float' ? 'list[float]' : 'list[int]') : elem });
  if (!__isNum(v)) __err('nanToNum', i, { name: name });
  return elem == 'int' ? Math.trunc(v) | 0 : elem == 'long long' ? Math.trunc(v) : v;
}
function __text(v, i, name) {
  if (Array.isArray(v)) __err('listToText', i, { name: name });
  return String(v);
}
function __list(v, i, name) {
  if (!Array.isArray(v)) __err(__PY ? 'pyListAssign' : 'wholeList', i, { name: name });
  return v.slice();
}
function __index(list, name, i, k) {
  if (list === null && __FLOW[name]) __err('notCreated', i, { name: name });
  var isText = typeof list == 'string';
  if (!Array.isArray(list) && !isText) __err('notList', i, { name: name });
  // Python 可以從後面數：a[-1] 是最後一個
  if (__PY && Number.isInteger(k) && k < 0 && k >= -list.length) return k + list.length;
  if (!(Number.isInteger(k) && k >= __BASE && k < list.length + __BASE)) {
    // C++ 的 array（__FIXED 是 array 的名稱）：大小固定，說明不一樣
    var key = isText ? (list.length ? 'textOutOfRange' : 'emptyText') : __FIXED[name] ? 'fixedRange' : (list.length ? 'outOfRange' : 'emptyList');
    __err(key, i, { name: name, len: list.length, max: list.length - 1 + __BASE, k: k });
  }
  return k - __BASE;
}
function __at(list, name, i, k) {
  var v = list[__index(list, name, i, k)];
  // 流程圖中建立的 array：還沒放值的格子是 undefined（C++ 裡是亂碼）
  if (v === undefined && Array.isArray(list)) __err('unsetItem', i, { name: name });
  return v;
}
// 流程圖中建立 array：int a[n];（每格都還沒放值；裝 struct 的每格是一筆全部 0 的 struct）
function __newArr(cur, name, i, n, sname) {
  if (cur !== null) __err('arrTwice', i, { name: name });
  if (!(Number.isInteger(n) && n >= 1 && n <= 100000)) __err('arrSize', i, { name: name, n: n });
  var a = [];
  for (var k = 0; k < n; k++) a.push(sname ? __new(sname) : undefined);
  return a;
}
function __set(list, name, i, k, v) {
  if (typeof list == 'string') __err('textItemSet', i, { name: name });
  list[__index(list, name, i, k)] = v;
}
function __push(list, name, i, v) {
  if (!Array.isArray(list)) __err('notListEdit', i, { name: name });
  if (Array.isArray(v)) __err('listInList', i, { name: name });
  list.push(v);
}
function __insert(list, name, i, k, v) {
  if (!Array.isArray(list)) __err('notListEdit', i, { name: name });
  if (Array.isArray(v)) __err('listInList', i, { name: name });
  // Python 的 insert 不會出錯：太大就放最後，負的從後面數
  if (__PY && Number.isInteger(k)) { if (k < 0) k = Math.max(0, list.length + k); list.splice(Math.min(k, list.length), 0, v); return; }
  if (!(Number.isInteger(k) && k >= __BASE && k <= list.length + __BASE)) {
    __err('insertRange', i, { name: name, len: list.length, max: list.length + __BASE, k: k });
  }
  list.splice(k - __BASE, 0, v);
}
function __remove(list, name, i, k) {
  if (!Array.isArray(list)) __err('notListEdit', i, { name: name });
  list.splice(__index(list, name, i, k), 1);
}
function __len(v, i) {
  if (__PY && v && (v.__map || v.__set)) return (v.__map || v.__set).length;
  if (!Array.isArray(v) && typeof v != 'string') __err('lenNotList', i, {});
  return v.length;
}
// 找不到：積木回傳 0（跟 Scratch 一樣），C++ 回傳 -1（0 是第一個索引）
function __find(list, v, i) {
  if (typeof list == 'string') return list.indexOf(String(v)) + __BASE;
  if (!Array.isArray(list)) __err('findNotList', i, {});
  for (var k = 0; k < list.length; k++) if (list[k] == v) return k + __BASE;
  return __BASE - 1;
}
function __has(list, v, i) { return __find(list, v, i) >= __BASE; }
function __clear(list, name, i) {
  if (list && (list.__map || list.__set)) { (list.__map || list.__set).length = 0; return; }
  if (!Array.isArray(list)) __err('notListEdit', i, { name: name });
  list.length = 0;
}
function __count(v, i) {
  if (!__isNum(v)) __err('countNotNum', i, {});
  return v;
}
// 二維清單（C++ 的 vector<vector<...>>）：表[r][c]，索引一律從 0 開始
function __cell(g, name, i, r, c) {
  if (!Array.isArray(g) || (g.length && !Array.isArray(g[0]))) __err('notGrid', i, { name: name });
  if (!g.length) __err('gridEmpty', i, { name: name });
  if (!(Number.isInteger(r) && r >= 0 && r < g.length)) __err('gridRow', i, { name: name, len: g.length, max: g.length - 1, k: r });
  var row = g[r];
  if (!(Number.isInteger(c) && c >= 0 && c < row.length)) __err('gridCol', i, { name: name, len: row.length, max: row.length - 1, k: c });
  return row;
}
function __at2(g, name, i, r, c) { return __cell(g, name, i, r, c)[c]; }
function __set2(g, name, i, r, c, v) { __cell(g, name, i, r, c)[c] = v; }
function __grid(name, i, r, c, fill, sname) {
  if (!(Number.isInteger(r) && r >= 0 && Number.isInteger(c) && c >= 0)) __err('gridSize', i, { name: name, r: r, c: c });
  var g = [];
  for (var k = 0; k < r; k++) { var row = []; for (var j = 0; j < c; j++) row.push(sname ? __new(sname) : fill); g.push(row); }
  return g;
}
// C++ 的 struct：__STRUCTS 是每種 struct 一開始的樣子（數字欄位 0、文字欄位 ""）
function __new(sname) { return JSON.parse(JSON.stringify(__STRUCTS[sname])); }
// 放進容器或存到另一個 struct 變數時複製一份（C++ 的 struct 是整筆複製，改原本的不會影響放進去的）
// {a, b}：照欄位的順序變成一筆（__FTYPES 是每個欄位的 C++ 型別）
function __rec(v, i, name, sname) {
  if (v && v.__brace) {
    var types = __FTYPES[sname] || {};
    var keys = Object.keys(types);
    if (v.__brace.length != keys.length) __err('braceCount', i, { name: name, n: keys.length, got: v.__brace.length });
    var o = {};
    for (var k = 0; k < keys.length; k++) {
      var x = v.__brace[k], ty = types[keys[k]];
      o[keys[k]] = ty.slice(-1) == '*' ? __ptr(x, i, name, ty.slice(0, -1)) : ty == 'string' ? __text(x, i, name) : ty == 'int' ? __int(x, i, name) : ty == 'long long' ? __long(x, i, name) : __num(x, i, name);
    }
    return o;
  }
  if (v && typeof v == 'object' && !Array.isArray(v) && !Object.keys(v).length) return v;
  return __canon(JSON.parse(JSON.stringify(v)), sname);
}
// 比大小（set、map 的鍵、priority_queue）：pair / struct 先比第一個欄位，一樣再比下一個
function __cmp(a, b) {
  if (a && typeof a == 'object') {
    for (var k in a) { var c = __cmp(a[k], b[k]); if (c) return c; }
    return 0;
  }
  return a < b ? -1 : a > b ? 1 : 0;
}
// 排好的陣列裡找 x：找到回傳 [true, 位置]；找不到回傳 [false, 該插入的位置]（key 是 map 的 [鍵, 值]）
function __bs(list, x, isMap) {
  var lo = 0, hi = list.length;
  while (lo < hi) {
    var mid = (lo + hi) >> 1, c = __cmp(isMap ? list[mid][0] : list[mid], x);
    if (c == 0) return [true, mid];
    if (c < 0) lo = mid + 1; else hi = mid;
  }
  return [false, lo];
}
// map 的鍵：int 去掉小數；鍵是 string 的不能放數字，鍵是數字的不能放文字
function __key(k, i, name, d) {
  if (d.k == 'string') { if (typeof k != 'string') __err('mapKeyText', i, { name: name, v: k }); return k; }
  if (typeof k == 'string') __err('mapKeyNum', i, { name: name, v: k });
  if (__PY) return k;
  return d.k == 'int' ? __int(k, i, name) : __long(k, i, name);
}
// m[k]：跟 C++ 一樣，沒有這個鍵時先放一個 0（string 是空的）再拿出來
// Python 的 dict 照放進去的順序（不會排序）：一個一個找
function __lin(list, x, isMap) {
  for (var j = 0; j < list.length; j++) if (__cmp(isMap ? list[j][0] : list[j], x) == 0) return [true, j];
  return [false, list.length];
}
function __mget(m, name, i, d, k) {
  k = __key(k, i, name, d);
  if (__PY) {
    var p = __lin(m.__map, k, true);
    if (!p[0]) __err('pyKeyError', i, { name: name, v: __pyrepr(k, false, true) });
    return m.__map[p[1]][1];
  }
  var r = __bs(m.__map, k, true);
  if (!r[0]) m.__map.splice(r[1], 0, [k, d.d]);
  return m.__map[r[1]][1];
}
function __mset(m, name, i, d, k, v) {
  k = __key(k, i, name, d);
  var r = (__PY ? __lin : __bs)(m.__map, k, true);
  if (r[0]) m.__map[r[1]][1] = v; else m.__map.splice(r[1], 0, [k, v]);
}
// set 放入：已經有了就不放（不重複），沒有就放在排好的位置
function __sins(s, name, i, v) {
  var r = __bs(s.__set, v, false);
  if (!r[0]) s.__set.splice(r[1], 0, v);
}
// map、set 的 erase(鍵)：沒有這個鍵就什麼都不做
function __erase(c, name, i, d, k) {
  if (c.__map) k = __key(k, i, name, d);
  var list = c.__map || c.__set, r = (__PY && c.__map ? __lin : __bs)(list, k, !!c.__map);
  // Python 的 del d[k]：沒有這個鍵會出錯（set 的 discard 不會）
  if (__PY && c.__map && !r[0]) __err('pyKeyError', i, { name: name, v: __pyrepr(k, false, true) });
  if (r[0]) list.splice(r[1], 1);
}
// priority_queue 放入：排好放（最後一個是 top：大的先出來的由小排到大，小的先出來的由大排到小）
function __pqpush(q, name, i, v, min) {
  var k = q.length;
  while (k > 0 && (min ? __cmp(q[k - 1], v) < 0 : __cmp(q[k - 1], v) > 0)) k--;
  q.splice(k, 0, v);
}
// C++ 的 stack、queue（都用陣列存：stack 最後一個是頂端；queue 第一個是最前面）
function __method(c, name, i, m, kind, a, b) {
  // string：s.substr(從哪個索引, 幾個字)；開始的位置超過長度時 C++ 會出錯，取的字太多只會取到最後
  if (m == 'substr') {
    if (!(Number.isInteger(a) && a >= 0 && a <= c.length)) __err('substrRange', i, { name: name, len: c.length, k: a });
    return b === undefined ? c.substr(a) : c.substr(a, Math.max(0, b));
  }
  // map、set 存在 __map、__set 裡（排好的）
  var items = kind == 'map' ? c.__map : kind == 'set' ? c.__set : c;
  if (m == 'size' || m == 'length') return items.length;
  if (m == 'empty') return items.length == 0;
  if (m == 'count') return __bs(items, kind == 'map' ? __key(a, i, name, b) : a, kind == 'map')[0] ? 1 : 0;
  if (!c.length) __err(kind == 'stack' ? 'stackEmpty' : kind == 'pq' ? 'pqEmpty' : 'queueEmpty', i, { name: name, m: m });
  return m == 'front' ? c[0] : c[c.length - 1];
}
// C++ 的 sort：只排前 n 個（沒給就是全部）；desc 由大到小
// keys 是 struct 的排序條件 [[欄位, 由大到小嗎], …]：前面的一樣大，才比下一個；全部一樣大照原本的順序（stable_sort）
function __sort(list, name, i, n, keys, desc, keyFn) {
  if (n === null) n = list.length;
  if (!(Number.isInteger(n) && n >= 0 && n <= list.length)) __err('sortRange', i, { name: name, n: n, len: list.length });
  var part = list.slice(0, n);
  // pair（Python 的 tuple）沒選欄位時整筆比：先比第一個，一樣再比第二個
  var cmp = function (x, y, down) { var c = __cmp(x, y); return down ? -c : c; };
  part.sort(function (p, q) {
    // Python 的 key=lambda x: …：比 key 算出來的值
    if (keyFn) return cmp(keyFn(p), keyFn(q), desc);
    if (!keys) return cmp(p, q, desc);
    for (var k = 0; k < keys.length; k++) {
      var c = cmp(p[keys[k][0]], q[keys[k][0]], keys[k][1]);
      if (c != 0) return c;
    }
    return 0;
  });
  for (var k = 0; k < n; k++) list[k] = part[k];
}
// max(a, b, ...)、min(a, b, ...)；只放一個 vector / array 時找裡面最大、最小的（C++ 的 *max_element）
function __maxmin(args, i, big) {
  var list = args.length == 1 ? args[0] : Array.prototype.slice.call(args);
  if (__PY && list && list.__set) list = list.__set;
  if (!Array.isArray(list) || (args.length == 1 && list.length && Array.isArray(list[0])) || list.length == 0 && args.length != 1) __err('maxArgs', i, {});
  if (!list.length) __err('maxEmpty', i, { name: '' });
  var best = list[0];
  for (var k = 0; k < list.length; k++) {
    if (list[k] && typeof list[k] == 'object') __err('maxStruct', i, {});
    if (big ? list[k] > best : list[k] < best) best = list[k];
  }
  return best;
}
// stoi：跟 C++ 一樣讀開頭的整數（"12abc" 是 12），開頭不是數字就出錯
function __stoi(v, i) {
  // Python 的 int( )：小數去掉小數部分；文字要整個是整數（前後可以有空白）
  if (__PY) {
    if (typeof v == 'number') return Math.trunc(v);
    if (typeof v == 'boolean') return v ? 1 : 0;
    if (!/^\\s*[+-]?\\d+\\s*$/.test(String(v))) __err('stoiBad', i, { v: v });
    return parseInt(String(v), 10);
  }
  var m = /^\\s*[+-]?\\d+/.exec(String(v));
  if (!m) __err('stoiBad', i, { v: v });
  return parseInt(m[0], 10) | 0;
}
// to_string：整數照原樣；有小數的跟 C++ 一樣寫到小數點後 6 位
// C++ 的字元（char）：執行時是一個字的文字，要算的時候變成編號（'a' 是 97）
function __ord(v) { return typeof v == 'string' ? (v.length ? v.charCodeAt(0) : 0) : v; }
function __chr(v) { return typeof v == 'string' ? v.charAt(0) : String.fromCharCode(((Math.trunc(v) % 256) + 256) % 256); }
function __isdigit(c) { c = __ord(c); return c >= 48 && c <= 57; }
function __isupper(c) { c = __ord(c); return c >= 65 && c <= 90; }
function __islower(c) { c = __ord(c); return c >= 97 && c <= 122; }
function __isalpha(c) { return __isupper(c) || __islower(c); }
function __toupper(c) { return __islower(c) ? __chr(__ord(c) - 32) : __chr(c); }
function __tolower(c) { return __isupper(c) ? __chr(__ord(c) + 32) : __chr(c); }
// s[k] = c：換掉文字裡的一個字（回傳新的文字）
function __setch(s, name, i, k, v) {
  if (typeof v == 'string' && v.length != 1) __err('setChar', i, { name: name, v: v });
  var at = __index(s, name, i, k);
  return s.slice(0, at) + __chr(v) + s.slice(at + 1);
}
function __tostr(v, fl) { if (__PY) return __pyrepr(v, fl); return typeof v == 'number' && !Number.isInteger(v) ? v.toFixed(6) : String(v); }
function __pop(c, name, i, kind) {
  if (!c.length) __err(kind == 'stack' ? 'stackEmpty' : kind == 'pq' ? 'pqEmpty' : 'queueEmpty', i, { name: name, m: 'pop' });
  if (kind == 'stack' || kind == 'pq') c.pop(); else c.shift();
}
// ---------- Python ----------
// print、str( ) 印出來的樣子：True / False、小數一定有小數點（3.0）、tuple 是 (1, 2)；quote 是文字要加引號（tuple、錯誤訊息裡）
function __pyrepr(v, fl, quote) {
  if (typeof v == 'boolean') return v ? 'True' : 'False';
  if (v === null || v === undefined) return 'None';
  if (typeof v == 'string') return quote ? "'" + v + "'" : v;
  if (typeof v == 'number') {
    if (!isFinite(v)) return isNaN(v) ? 'nan' : v > 0 ? 'inf' : '-inf';
    if (!fl && Number.isInteger(v)) {
      if (!Number.isSafeInteger(v)) __err('pyBig', -1, {});
      return String(v);
    }
    var a = Math.abs(v);
    if (a != 0 && (a >= 1e16 || a < 1e-4)) return v.toExponential().replace(/e([+-])(\\d)$/, 'e$10$2');
    return Number.isInteger(v) ? v.toFixed(1) : String(v);
  }
  if (Array.isArray(v)) return '[' + v.map(function (x) { return __pyrepr(x, false, true); }).join(', ') + ']';
  if (v && typeof v == 'object') {
    var ks = Object.keys(v);
    return '(' + ks.map(function (k) { return __pyrepr(v[k], false, true); }).join(', ') + (ks.length == 1 ? ',)' : ')');
  }
  return String(v);
}
// print(*a)：一項一項用空白隔開；二維 list 一列一行；dict 一行一個「鍵 值」；set 由小到大；fl 是裡面裝的是不是 float
function __pyshow(v, fl) {
  var r = function (x) { return __pyrepr(x, fl, false); };
  if (v && v.__map) return v.__map.map(function (p) { return __pyrepr(p[0]) + ' ' + r(p[1]); }).join('\\n');
  if (v && v.__set) return v.__set.map(r).join(' ');
  if (Array.isArray(v)) {
    if (v.length && Array.isArray(v[0])) return v.map(function (row) { return row.map(r).join(' '); }).join('\\n');
    return v.map(r).join(' ');
  }
  return r(v);
}
function __pyint(v, i, name) {
  v = __num(v, i, name);
  if (!Number.isInteger(v)) __err('pyNotInt', i, { name: name, v: __pyrepr(v, true) });
  if (!Number.isSafeInteger(v)) __err('pyBig', i, {});
  return v;
}
// a = [1, 2, 3]：整個 list 換掉，每一項照 list 裝的型別檢查（複製一份）
function __pylist(v, i, name, elem, sname) {
  if (!Array.isArray(v)) __err('pyListType', i, { name: name });
  return v.map(function (x) { return sname ? __rec(x, i, name, sname) : __listItem(x, i, name, elem); });
}
function __pygrid(v, i, name, elem, sname) {
  if (!Array.isArray(v) || v.some(function (row) { return !Array.isArray(row); })) __err('pyGridType', i, { name: name });
  return v.map(function (row) { return __pylist(row, i, name, elem, sname); });
}
// list + list：接起來
function __ladd(a, b) { return Array.isArray(a) && Array.isArray(b) ? a.concat(b) : a + b; }
// 讀一整行（input()）
function __line(input, i, name) {
  if (!input.length) __err('noInput', i, { name: name });
  return input.shift();
}
// int(input())：這一行要剛好是一個整數
function __pyInInt(s, i, name) {
  var w = s.trim();
  if (/\\s/.test(w)) __err('pyOneValue', i, { v: s, name: name });
  if (!/^[+-]?\\d+$/.test(w)) __err('inputNotNum', i, { v: s, name: name });
  return Number(w);
}
function __pyInFloat(s, i, name) {
  var w = s.trim();
  if (/\\s/.test(w)) __err('pyOneValue', i, { v: s, name: name });
  if (!/^[+-]?(\\d+\\.?\\d*|\\.\\d+)([eE][+-]?\\d+)?$/.test(w)) __err('pyFloatBad', i, { v: s, name: name });
  return Number(w);
}
// a, b = input().split()：個數要剛好
function __words(s, i, name, n) {
  var w = s.trim() == '' ? [] : s.trim().split(/\\s+/);
  if (w.length != n) __err('pyLineCount', i, { v: s, name: name, got: w.length, n: n });
  return w;
}
// list(map(int, input().split()))
function __pyInList(s, i, name, kind) {
  var w = s.trim() == '' ? [] : s.trim().split(/\\s+/);
  return w.map(function (x) { return kind == 'str' ? x : kind == 'float' ? __pyInFloat(x, i, name) : __pyInInt(x, i, name); });
}
function __pydiv(a, b, i) {
  if (b == 0) __err('intDivZero', i, {});
  return a / b;
}
// // 是無條件捨去到整數（往小的方向：-7 // 2 是 -4）
function __fdiv(a, b, i) {
  if (b == 0) __err('intDivZero', i, {});
  return Math.floor(a / b);
}
// % 的結果跟除數同號（-7 % 2 是 1）
function __pymod(a, b, i) {
  if (b == 0) __err('intDivZero', i, {});
  var r = a % b;
  return r != 0 && (r < 0) != (b < 0) ? r + b : r;
}
function __pow(a, b) { return Math.pow(a, b); }
// "-" * 10
function __smul(a, b) {
  // [0] * n：n 個 0（裡面的東西照樣複製，跟 Python 一樣是同一個）
  if (Array.isArray(a) || Array.isArray(b)) {
    var list = Array.isArray(a) ? a : b, n = Array.isArray(a) ? b : a, out = [];
    for (var k = 0; k < n; k++) out = out.concat(list);
    return out;
  }
  return typeof a == 'string' ? a.repeat(Math.max(0, b)) : b.repeat(Math.max(0, a));
}
// 比較（== 會比 list、tuple 裡面的值；0 <= x < 10 每一段都要成立）
function __eq(a, b) {
  if (a && b && typeof a == 'object' && typeof b == 'object') return __cmp(a.__set || a.__map || a, b.__set || b.__map || b) == 0 && Object.keys(a).length == Object.keys(b).length;
  return a == b && (typeof a == 'string') == (typeof b == 'string');
}
function __cmpop(x, op, y, i) {
  if (op == 'in') return __in(x, y, i);
  if (op == 'notin') return !__in(x, y, i);
  if (op == '==') return __eq(x, y);
  if (op == '!=') return !__eq(x, y);
  if ((typeof x == 'string') != (typeof y == 'string')) __err('pyTypeCmp', i, {});
  var c = __cmp(x, y);
  return op == '<' ? c < 0 : op == '<=' ? c <= 0 : op == '>' ? c > 0 : c >= 0;
}
function __chain(i) {
  for (var k = 1; k + 2 < arguments.length; k += 2) if (!__cmpop(arguments[k], arguments[k + 1], arguments[k + 2], i)) return false;
  return true;
}
function __in(x, c, i) {
  if (typeof c == 'string') { if (typeof x != 'string') __err('pyStrIn', i, {}); return c.indexOf(x) >= 0; }
  if (c && c.__map) return __lin(c.__map, x, true)[0];
  if (c && c.__set) return __lin(c.__set, x, false)[0];
  if (Array.isArray(c)) return __lin(c, x, false)[0];
  __err('pyInType', i, {});
}
// heapq 的 h[0]：最小的（存的時候最後一個是最小的）
function __pqtop(h, name, i) {
  if (!h.length) __err('pqEmpty', i, { name: name, m: '' });
  return h[h.length - 1];
}
// s[a:b:c]
function __slice(v, i, a, b, c) {
  var n = v.length, step = c == null ? 1 : c;
  if (step == 0) __err('pyRangeStep', i, {});
  var fix = function (x, d) { if (x == null) return d; if (x < 0) x += n; return step > 0 ? Math.min(Math.max(x, 0), n) : Math.min(Math.max(x, -1), n - 1); };
  var s = fix(a, step > 0 ? 0 : n - 1), e = fix(b, step > 0 ? n : -1), out = [];
  for (var k = s; step > 0 ? k < e : k > e; k += step) out.push(v[k]);
  return typeof v == 'string' ? out.join('') : out;
}
// for x in …：先複製一份（字串是一個一個字、dict 是鍵）
function __iter(v, i, heap) {
  if (heap) __err('pyIterHeap', i, {});
  if (typeof v == 'string') return Array.from(v);
  if (v && v.__map) return v.__map.map(function (p) { return p[0]; });
  if (v && v.__set) return v.__set.slice();
  if (Array.isArray(v)) return v.slice();
  __err('pyIterType', i, {});
}
// 字串、list、dict 的函式
function __pm(o, m, i, a, b) {
  if (typeof o == 'string') {
    switch (m) {
      case 'upper': return o.toUpperCase();
      case 'lower': return o.toLowerCase();
      case 'strip': return o.trim();
      case 'replace': return o.split(String(a)).join(String(b));
      case 'split': return a === undefined ? (o.trim() == '' ? [] : o.trim().split(/\\s+/)) : o.split(String(a));
      case 'find': return o.indexOf(String(a));
      case 'count': return a === '' ? o.length + 1 : o.split(String(a)).length - 1;
      case 'isdigit': return /^[0-9]+$/.test(o);
      case 'isalpha': return /^\\p{L}+$/u.test(o);
      case 'isupper': return /\\p{Lu}/u.test(o) && !/\\p{Ll}/u.test(o);
      case 'islower': return /\\p{Ll}/u.test(o) && !/\\p{Lu}/u.test(o);
      case 'startswith': return o.indexOf(String(a)) == 0;
      case 'endswith': return o.length >= String(a).length && o.slice(o.length - String(a).length) == String(a);
    }
  }
  else if (o && o.__map) {
    if (m == 'get') { var p = __lin(o.__map, a, true); return p[0] ? o.__map[p[1]][1] : b === undefined ? null : b; }
  }
  else if (Array.isArray(o)) {
    if (m == 'index') { var q = __lin(o, a, false); if (!q[0]) __err('pyNotInList', i, { v: __pyrepr(a, false, true) }); return q[1]; }
    if (m == 'count') return o.filter(function (x) { return __cmp(x, a) == 0; }).length;
  }
  __err('pyNoMethod', i, { m: m });
}
function __float(v, i) {
  if (typeof v == 'number') return v;
  if (typeof v == 'boolean') return v ? 1 : 0;
  var w = String(v).trim();
  if (!/^[+-]?(\\d+\\.?\\d*|\\.\\d+)([eE][+-]?\\d+)?$/.test(w)) __err('pyFloatBad', i, { v: v });
  return Number(w);
}
function __abs(v, i) { return Math.abs(__num(v, i, 'abs')); }
function __sum(v, i) {
  var list = v && v.__set ? v.__set : v;
  if (!Array.isArray(list)) __err('maxArgs', i, {});
  return list.reduce(function (s, x) { return s + x; }, 0);
}
function __ordp(c, i) {
  if (typeof c != 'string' || Array.from(c).length != 1) __err('pyOrd', i, {});
  return c.codePointAt(0);
}
function __chrp(k, i) { return String.fromCodePoint(__pyint(k, i, 'chr')); }
// round：剛好一半時取偶數（round(2.5) 是 2，跟 Python 一樣）
function __round(x, i, nd) {
  x = __num(x, i, 'round');
  if (nd !== undefined) { var p = Math.pow(10, nd); return Math.round(x * p) / p; }
  var f = Math.floor(x), d = x - f;
  return d > 0.5 ? f + 1 : d < 0.5 ? f : (f % 2 == 0 ? f : f + 1);
}
// [0] * n：建立 n 格的 list（二維用 __grid）
function __pyfill(name, i, n, fill, sname) {
  n = __pyint(n, i, name);
  var a = [];
  for (var k = 0; k < n; k++) a.push(sname ? __new(sname) : fill);
  return a;
}

// 輸出清單：一項一項用空白隔開；二維清單一列一行
function __show(v) {
  // C++ 的 cout 印 true / false 是 1 / 0（例如 s.empty()）
  if (typeof v == 'boolean' && __BASE == 0) return v ? 1 : 0;
  // map：一行一個「鍵 值」；set：由小到大用空白隔開
  if (v && v.__map) {
    if (v.__map.some(function (p) { return p[1] && typeof p[1] == 'object'; })) __err('showStruct', -1, {});
    return v.__map.map(function (p) { return p[0] + ' ' + p[1]; }).join('\\n');
  }
  if (v && v.__set) v = v.__set;
  if (__isPtr(v) || (v && v.__ref)) __err('showPtr', -1, {});
  if (v && typeof v == 'object' && !Array.isArray(v)) __err('showStruct', -1, {});
  if (!Array.isArray(v)) return v;
  if (v.some(function (x) { return x === undefined; })) __err('unsetShow', -1, {});
  if (v.length && v[0] && typeof v[0] == 'object' && !Array.isArray(v[0])) __err('showStruct', -1, {});
  if (v.some(function (row) { return Array.isArray(row) && row.some(function (x) { return x && typeof x == 'object'; }); })) __err('showStruct', -1, {});
  if (v.length && Array.isArray(v[0])) return v.map(function (row) { return row.join(' '); }).join('\\n');
  return v.join(' ');
}
// ---- C++ 的指標（linked list）----
// new 出來的每一筆放在 __H（第幾格就是地址 #幾）。指標的值是 __P[地址]：指到同一筆的永遠是同一個物件，== 才比得出一樣；
// nullptr 是 null。指標的指標（Node**）是 {__ref: 名稱, g: 讀, s: 存}，指到某個指標變數或某一筆的指標欄位
var __H = [null], __P = [null];
function __isPtr(v) { return v !== null && typeof v == 'object' && typeof v.__ptr == 'number'; }
function __alloc(i, sname, init) {
  if (__H.length > 100000) __err('tooManyNew', i, {});
  var o = init ? __rec(init, i, 'new ' + sname, sname) : __new(sname);
  var id = __H.length;
  __H.push({ s: sname, v: o, del: false });
  __P.push({ __ptr: id });
  return __P[id];
}
// p 指到的那一筆：p 不能是 nullptr，也不能已經 delete 了
function __d(p, i, name) {
  if (p === null || p === undefined) __err('nullDeref', i, { name: name });
  if (!__isPtr(p) || !__H[p.__ptr]) __err('notPtr', i, { name: name });
  var h = __H[p.__ptr];
  if (h.del) __err('useAfterDelete', i, { name: name, id: p.__ptr });
  return h.v;
}
// *x：Node** 拿到它指到的那個指標；Node* 是它指到的那一筆
function __star(x, i, name) {
  if (x && typeof x == 'object' && x.__ref) return x.g();
  return __d(x, i, name);
}
// *pp = v
function __put(x, i, name, v) {
  if (x === null || x === undefined) __err('nullDeref', i, { name: name });
  if (!(x && x.__ref)) __err('notPtr', i, { name: name });
  x.s(v);
}
// &head（變數）、&p->next（某一筆的指標欄位）
// 指到同一個地方的永遠是同一個物件（== 才比得出一樣），例如 p == &x、pp == &head
var __R = {};
function __sameRef(key, g, s) {
  var r = __R[key] || (__R[key] = { __ref: key });
  r.g = g; r.s = s;
  return r;
}
function __vref(g, s, name) { return __sameRef(name, g, s); }
function __fref(p, i, name, f) {
  var o = __d(p, i, name);
  return __sameRef('#' + p.__ptr + '.' + f, function () { return o[f]; }, function (v) { o[f] = v; });
}
// 存進 Node* 的值要是指到同一種 struct 的指標或 nullptr
function __ptr(v, i, name, sname) {
  if (v === null || v === undefined) return null;
  if (!__isPtr(v) || !__H[v.__ptr] || __H[v.__ptr].s != sname) __err('needPtr', i, { name: name, s: sname });
  return v;
}
function __pref(v, i, name, sname) {
  if (v === null || v === undefined) return null;
  if (!(v && typeof v == 'object' && v.__ref)) __err('needPtr2', i, { name: name, s: sname });
  return v;
}
// 存進 int*、int** 的值要是地址（&x、&p）或 nullptr
function __iptr(v, i, name, level) {
  if (v === null || v === undefined) return null;
  if (!(v && typeof v == 'object' && v.__ref)) __err(level == 1 ? 'needIntPtr' : 'needIntPtr2', i, { name: name });
  return v;
}
function __free(p, i, name) {
  if (p === null || p === undefined) return;
  if (!__isPtr(p) || !__H[p.__ptr]) __err('notPtr', i, { name: name });
  var h = __H[p.__ptr];
  if (h.del) __err('doubleDelete', i, { name: name, id: p.__ptr });
  h.del = true;
}
// 複製 struct 之後，指標欄位換回同一個物件（== 才比得出一樣）
function __canon(o, sname) {
  var types = __FTYPES[sname] || {};
  for (var k in types) if (types[k].slice(-1) == '*' && o && o[k]) o[k] = __P[o[k].__ptr];
  return o;
}
`;

interface CodeResult {
  code: string;
  next: FlowNode | undefined;
  /** 這條路以 break / continue 結束（積木後面不接箭頭） */
  jumps?: boolean;
}

/** 把流程圖逐一走訪，產生對應的 JavaScript 程式碼 */
class CodeGenerator {
  private readonly nodes: (FlowNode | null)[];
  private readonly diagram: Diagram;
  private vars: VarStore;
  private readonly varStr: string;
  private readonly counter = { n: 0 };
  /** 第幾張流程圖：0 是主程式，模組依序是 1、2… */
  private readonly sheet: number;
  private readonly modules: ModuleInfo[];
  /** 在模組裡：這個模組的參數 */
  private readonly params: ParamInfo[];
  /** 在模組裡：這個模組的區域變數（只有 C++） */
  private readonly locals: LocalVar[];
  /** Scratch 的模組：可以用「主流程的a」（見 withParams） */
  private readonly globalRefs: boolean;
  /** 主程式：「開始」後面先宣告 main 自己的變數（C++，見 buildRun） */
  mainPrelude = '';
  /** 正在哪些 for 迴圈裡面（計數變數的名稱，外層在前） */
  private loopStack: string[] = [];
  /** 在幾層迴圈裡面（break / continue 只能用在迴圈裡） */
  private loopDepth = 0;
  /** 在幾層判斷裡面（建立 array 要在最外層） */
  private ifDepth = 0;

  /**
   * 在 for 迴圈裡面：計數變數當成 int 變數（算式、整數除法才認得它）；
   * Python 的 for x in …：照裡面放的東西決定型別（字串的每個字是 str、list[float] 的每項是 float、二維 list 的每一列是 list…）
   */
  private withLoopVar<T>(name: string, f: () => T, as: { type: VarType; init: string; float?: boolean } = { type: '數字', init: '0' }): T {
    const saved = this.vars;
    const key = ({ 數字: 'number', 文字: 'text', 清單: 'array', 結構: 'record' } as Record<string, keyof VarStore['type_var_list']>)[as.type] ?? 'number';
    this.vars = {
      ...saved,
      var_list: { name: [...saved.var_list.name, name], value: [...saved.var_list.value, as.init] },
      type_var_list: { ...saved.type_var_list, [key]: [...saved.type_var_list[key], name] },
      floats: as.float ? [...(saved.floats ?? []), name] : saved.floats,
    };
    this.loopStack.push(name);
    try {
      return f();
    }
    finally {
      this.loopStack.pop();
      this.vars = saved;
    }
  }

  /** 迴圈裡面不能改 for 的計數變數（由第三段 i++ 來改） */
  private checkLoopVarChange(node: FlowNode, target: string) {
    const name = target.trim();
    if (this.loopStack.includes(name)) {
      this.fail(t(`${label(node)}：「${name}」是 for 迴圈的計數變數，要靠迴圈的第三段（例如 ${name}++）來改，迴圈裡面不能改它。`, `${label(node)}: "${name}" is the counter of a for loop. Change it in the third part of the loop (like ${name}++), not inside the loop.`), node);
    }
  }

  constructor(diagram: Diagram, vars: VarStore, sheet = 0, modules: ModuleInfo[] = [], params: ParamInfo[] = [], locals: LocalVar[] = []) {
    this.diagram = diagram;
    this.nodes = diagram.nodes;
    this.vars = withParams(vars, params, locals, sheet > 0);
    this.sheet = sheet;
    this.modules = modules;
    this.params = params;
    this.locals = locals.filter(v => v.name.trim() != '');
    this.globalRefs = sheet > 0 && getTarget() == 'scratch';
    this.py = isPython();
    // 每一步都把所有變數的值記下來。全域變數用 __globals()（寫在最外層，模組裡同名的參數蓋不到它）；
    // 正在執行的模組（一層一層）的參數和區域變數在 __frames，Update_output 時一起記下來（見 frameGetter）
    this.varStr = '__globals()';
  }

  /** 學習目標是 Python */
  private readonly py: boolean;

  /** 積木在這張流程圖裡的 index（找箭頭用） */
  private idx(node: FlowNode) {
    return this.nodes.indexOf(node);
  }

  /** 積木在整個程式裡的編號（逐步執行、錯誤訊息標出積木用；見 modules.ts） */
  private gid(node: FlowNode) {
    return sheetId(this.sheet, this.idx(node));
  }

  /** 錯誤訊息前面加上「在模組「X」裡」，學生才知道是哪一張流程圖 */
  private where(message: string) {
    return this.sheet == 0 ? message : t(`模組「${this.moduleName()}」裡：`, `In the module "${this.moduleName()}": `) + message;
  }

  private moduleName() {
    return this.modules[this.sheet - 1]?.name ?? '';
  }

  private fail(message: string, node: FlowNode | null): never {
    throw new FlowError(this.where(message), node ? this.gid(node) : null);
  }

  private isList(name: string) {
    return this.vars.type_var_list.array.includes(name);
  }

  /** C++ 的 array：大小固定，不能加入、插入、刪除 */
  private isFixed(name: string) {
    return this.vars.type_var_list.fixed.includes(name);
  }

  /** C++ 的 stack、queue、priority_queue（放入、取出）、set（放入、刪除） */
  private containerKind(name: string): 'stack' | 'queue' | 'pq' | 'set' | null {
    const ty = this.vars.type_var_list;
    return ty.stack.includes(name) ? 'stack' : ty.queue.includes(name) ? 'queue' : ty.pq.includes(name) ? 'pq' : ty.set.includes(name) ? 'set' : null;
  }

  /** C++ 的 map */
  private isMap(name: string) {
    return this.vars.type_var_list.map.includes(name);
  }

  /** map 的鍵是什麼型別、沒有這個鍵時的值（m[k] 用；見 __mget） */
  private mapDesc(name: string) {
    const holds = this.vars.var_list.value[this.vars.var_list.name.indexOf(name)];
    const { value } = mapParts(holds);
    const def = findStruct(value) ? JSON.stringify(Object.fromEntries(findStruct(value)!.fields.map(f => [f.name, fieldInit(f)]))) : value == '文字' ? '""' : '0';
    return `{k: ${JSON.stringify(mapKeyCppType(holds))}, d: ${def}}`;
  }

  /** 變數後面接 [ ] 一律交給 __at/__set 檢查：清單是第幾項、文字是第幾個字，數字會提示不能用 */
  private isVar(name: string) {
    return this.vars.var_list.name.includes(name);
  }

  private isGrid(name: string) {
    return this.vars.type_var_list.grid.includes(name);
  }

  /** 二維清單裡裝的是文字嗎（變數表的初始值欄選「裝文字」） */
  private gridHoldsText(name: string) {
    return this.vars.var_list.value[this.vars.var_list.name.indexOf(name)] == '文字';
  }

  /** C++ 的 int 變數（或參數）：存進去的值小數會被去掉 */
  private isIntVar(name: string) {
    return isCode() && this.vars.type_var_list.number.includes(name) && !(this.vars.floats ?? []).includes(name);
  }

  /** C++ 的 long long：不會溢位 */
  private isLongVar(name: string) {
    return getTarget() == 'cpp' && (this.vars.longs ?? []).includes(name);
  }

  /** 存進數字變數用的檢查：int（會溢位）、long long、float */
  private numConv(name: string) {
    if (this.py) return this.isIntVar(name) ? '__pyint' : '__num';
    return this.isLongVar(name) ? '__long' : this.isIntVar(name) ? '__int' : '__num';
  }

  /**
   * C++ 的清單、二維清單有型別：裝 int / float 的只能放數字（int 去掉小數），裝 string 的只能放文字。
   * Scratch、Blockly 的清單什麼都能放，照原樣
   */
  private item(list: string, value: string, i: number) {
    if (!isCode() || !(this.isList(list) || this.isGrid(list) || this.containerKind(list) || this.isMap(list))) return value;
    let holds = this.vars.var_list.value[this.vars.var_list.name.indexOf(list)];
    // map：放的是值
    if (this.isMap(list)) holds = mapParts(holds).value;
    // 裝 struct：複製一份放進去
    if (findStruct(holds)) return `__rec(${value}, ${i}, ${JSON.stringify(list)}, ${JSON.stringify(holds)})`;
    // 裝指標（queue<Node*>）：要是指到同一種 struct 的指標或 nullptr
    if (ptrElem(holds)) return `__ptr(${value}, ${i}, ${JSON.stringify(list)}, ${JSON.stringify(ptrElem(holds))})`;
    const elem = elemCppType(holds);
    return `__listItem(${value}, ${i}, ${JSON.stringify(list)}, ${JSON.stringify(elem)})`;
  }

  /** 輸入到清單：C++ 裝 string 的清單讀成文字（"5" 也是文字），其他照 Scratch（看起來是數字就當數字） */
  private listReader(list: string) {
    return isCode() && this.vars.var_list.value[this.vars.var_list.name.indexOf(list)] == '文字' ? '__inText' : '__inList';
  }

  /** 二維清單的一格「表[a][b]」：名稱後面的 [ 是第 k 個，配對的 ] 後面緊接著另一個 [ */
  private isCell(tokens: Token[], k: number) {
    const name = tokens[k - 1];
    if (name?.type != 'name' || !this.isGrid(name.text)) return false;
    let depth = 0;
    for (let j = k; j < tokens.length; j++) {
      if (tokens[j].text == '[') depth++;
      else if (tokens[j].text == ']' && --depth == 0) return tokens[j + 1]?.text == '[';
    }
    return false;
  }

  /** 學生寫的運算式 → JavaScript：清單或文字[第幾項]、二維清單[列][行]、長度(清單或文字)、判斷式的 and/or/= */
  /** C++：運算式是不是整數（int）——整數 / 整數 要照 C++ 去掉小數 */
  private isIntExpr(e: Expr): boolean {
    // C++ 的字元算的時候是整數（'7' - '0' 是 7）
    if (exprType(e, varInfoMap(this.vars), this.modules) == 'char') return true;
    const { array, grid, stack, queue } = this.vars.type_var_list;
    const holdsInt = (name: string) => (array.includes(name) || grid.includes(name) || stack.includes(name) || queue.includes(name)) && ['數字', '長整數'].includes(this.vars.var_list.value[this.vars.var_list.name.indexOf(name)]);
    switch (e.t) {
      case 'num': return !e.v.includes('.');
      case 'method': return e.name == 'size' || e.name == 'length' || (e.name != 'empty' && e.name != 'substr' && e.obj.t == 'var' && holdsInt(e.obj.name));
      case 'field':
      case 'arrow': {
        const f = fieldOf(e, varInfoMap(this.vars));
        return f?.type == '數字' && !f.float;
      }
      case 'var': {
        // ::a：照全域 a 的型別
        const scoped = scopedName(e.name);
        if (scoped != null) {
          const g = this.vars.globalVars;
          return !!g && g.type_var_list.number.includes(scoped) && !(g.floats ?? []).includes(scoped);
        }
        return this.isIntVar(e.name);
      }
      case 'idx':
        if (e.obj.t == 'var') return array.includes(e.obj.name) && holdsInt(e.obj.name);
        return e.obj.t == 'idx' && e.obj.obj.t == 'var' && grid.includes(e.obj.obj.name) && holdsInt(e.obj.obj.name);
      case 'call':
        // max(v)：容器裝整數就是整數；max(a, b)：每個都是整數才是
        if (e.fn == 'max' || e.fn == 'min') return e.args.length == 1 ? e.args[0].t == 'var' && holdsInt(e.args[0].name) : e.args.every(a => this.isIntExpr(a));
        return e.fn == 'len' || e.fn == 'find' || e.fn == 'stoi';
      case 'fcall': {
        const m = this.modules.find(x => x.name == e.name);
        return m?.returns == '數字' && !m.returnsFloat;
      }
      case 'neg': return this.isIntExpr(e.a);
      // *p：p 是 int*
      case 'deref': return isIntDeref(e, varInfoMap(this.vars));
      case 'bin': return ['+', '-', '*', '/', '%'].includes(e.op) && this.isIntExpr(e.a) && this.isIntExpr(e.b);
      default: return false;
    }
  }

  /**
   * C++ 要包起來的地方：「整數 / 整數」改成 __idiv(a, b)（去掉小數，跟 C++ 一樣）；
   * 字元（char）拿來算或跟數字比的時候改成 __ord(c)（'a' 變成 97）。
   * 回傳每個 token 前面要加的字、後面要加的字（外層的先開、後關）、哪些 / 換成逗號
   */
  private rewrites(text: string, i: number) {
    const pre = new Map<number, { len: number; s: string }[]>();
    const post = new Map<number, { len: number; s: string }[]>();
    /** 換成別的字的 token（例如 / 換成逗號） */
    const ops = new Map<number, string>();
    if (this.py) {
      this.pyRewrites(text, i, pre, post, ops);
      return { pre, post, ops };
    }
    if (getTarget() != 'cpp') return { pre, post, ops };
    const { e: root, spans } = parseExprSpans(text);
    const map = varInfoMap(this.vars);
    const toks = tokenize(text);
    /** 第 a 到 b - 1 個 token 的原文（錯誤說明裡用，例如「p->next」） */
    const src = (a: number, b: number) => toks.slice(a, b).map(x => x.text).join('');
    const add = (m: typeof pre, k: number, x: { len: number; s: string }) => { if (!m.has(k)) m.set(k, []); m.get(k)!.push(x); };
    /** 第 from 到 to - 1 個 token 包起來 */
    const wrap = (from: number, to: number, open: string, close: string) => {
      add(pre, from, { len: to - from, s: open });
      add(post, to - 1, { len: to - from, s: close });
    };
    const type = (x: Expr) => exprType(x, map, this.modules);
    const ord = (x: Expr) => {
      const sp = spans.get(x);
      if (sp && type(x) == 'char') wrap(sp[0], sp[1], '__ord(', ')');
    };
    const visit = (e: Expr) => {
      switch (e.t) {
        case 'bin': {
          visit(e.a);
          visit(e.b);
          if (e.op == '/' && e.span && this.isIntExpr(e.a) && this.isIntExpr(e.b)) {
            const [from, at, to] = e.span;
            wrap(from, to, '__idiv(', `, ${i})`);
            ops.set(at, ', ');
          }
          const ta = type(e.a), tb = type(e.b);
          // 字拿來算：'a' + 1、s[i] - '0'（文字接起來的 + 不算）
          if (['+', '-', '*', '/', '%'].includes(e.op) && !(e.op == '+' && (ta == 'str' || tb == 'str'))) {
            ord(e.a);
            ord(e.b);
          }
          // 字跟數字比：c >= 65（字跟字比照原樣就可以）
          if (['==', '!=', '<', '<=', '>', '>='].includes(e.op)) {
            if (ta == 'char' && tb == 'num') ord(e.a);
            if (tb == 'char' && ta == 'num') ord(e.b);
          }
          break;
        }
        case 'idx': visit(e.obj); visit(e.index); break;
        case 'method': visit(e.obj); e.args.forEach(visit); break;
        case 'field': visit(e.obj); break;
        case 'call': case 'fcall': e.args.forEach(visit); break;
        case 'neg': visit(e.a); ord(e.a); break;
        case 'not': visit(e.a); break;
        case 'brace': e.items.forEach(visit); break;
        // ---- C++ 的指標：p->next → __d(p, 積木, "p").next（nullptr、delete 過的會出錯） ----
        case 'arrow':
          visit(e.obj);
          if (e.at) {
            const [from, dash] = e.at;
            wrap(from, dash, '__d(', `, ${i}, ${JSON.stringify(src(from, dash))})`);
            ops.set(dash, '.');
            ops.set(dash + 1, '');
          }
          break;
        // *pp → __star(pp, 積木, "pp")
        case 'deref':
          visit(e.a);
          if (e.at) {
            const [star, end] = e.at;
            ops.set(star, '');
            wrap(star + 1, end, '__star(', `, ${i}, ${JSON.stringify(src(star + 1, end))})`);
          }
          break;
        // &head → 讀、存 head 的一對函式；&p->next → __fref(p, 積木, "p", "next")
        case 'addr': {
          if (!e.at) break;
          const [amp, end] = e.at;
          const a = e.a;
          if (a.t == 'var' && end == amp + 2) {
            ops.set(amp, '__vref(function () { return ');
            add(post, amp + 1, { len: 1, s: `; }, function (__v) { ${a.name} = __v; }, ${JSON.stringify(a.name)})` });
          }
          else if (a.t == 'arrow' && a.at) {
            visit(a.obj);
            const [from, dash] = a.at;
            ops.set(amp, '__fref(');
            ops.set(dash, `, ${i}, ${JSON.stringify(src(from, dash))}, `);
            ops.set(dash + 1, '');
            ops.set(dash + 2, JSON.stringify(a.name) + ')');
          }
          break;
        }
        case 'null':
          if (e.at != null) ops.set(e.at, 'null');
          break;
        // new Node → __alloc(積木, "Node")；new Node{5, nullptr} → __alloc(積木, "Node", {__brace: [5, null]})
        case 'new': {
          e.init?.forEach(visit);
          if (!e.at) break;
          const [nw, nm, close] = e.at;
          ops.set(nw, `__alloc(${i}, `);
          if (e.init) {
            ops.set(nm, JSON.stringify(e.sname) + ', ');
            add(post, close, { len: close - nw + 1, s: ')' });
          }
          else {
            ops.set(nm, JSON.stringify(e.sname) + ')');
            if (close >= 0) {
              ops.set(nm + 1, '');
              ops.set(close, '');
            }
          }
          break;
        }
      }
    };
    visit(root);
    return { pre, post, ops };
  }

  /**
   * Python 要換掉的地方（JavaScript 沒有、或意思不一樣的寫法）：
   * / // % ** → __pydiv、__fdiv、__pymod、__pow（除以 0 要出錯；// 和 % 照 Python 往小的方向）；比較（含 in、not in、連著比）→ __chain；
   * not → !( )；True/False；(a, b) → 一整筆 tuple；t[0] → 欄位；h[0] → heap 最小的；s[a:b] → __slice；s.upper() → __pm
   */
  private pyRewrites(text: string, i: number, pre: Map<number, { len: number; s: string }[]>, post: Map<number, { len: number; s: string }[]>, ops: Map<number, string>) {
    const { e: root, spans, marks } = parseExprSpans(text);
    const map = varInfoMap(this.vars);
    const add = (m: typeof pre, k: number, x: { len: number; s: string }) => { if (!m.has(k)) m.set(k, []); m.get(k)!.push(x); };
    const wrap = (from: number, to: number, open: string, close: string) => {
      add(pre, from, { len: to - from, s: open });
      add(post, to - 1, { len: to - from, s: close });
    };
    const type = (x: Expr) => exprType(x, map, this.modules);
    const span = (x: Expr) => spans.get(x) ?? [0, 0];
    const fail = (message: string) => { throw new FlowError(this.where(message), i); };
    const visit = (e: Expr) => {
      switch (e.t) {
        case 'bool': ops.set(marks.get(e)![0], e.v ? 'true' : 'false'); break;
        case 'list': e.items.forEach(visit); break;
        case 'bin': {
          visit(e.a);
          visit(e.b);
          const at = marks.get(e) ?? [];
          const [from, to] = span(e);
          const ta = type(e.a), tb = type(e.b);
          if (e.op == '+' && ((ta == 'str' && tb == 'num') || (ta == 'num' && tb == 'str'))) {
            fail(t(`「${text.trim()}」：Python 不能把文字和數字直接用 + 接起來（TypeError），數字要先用 str( ) 變成文字，例如 "答案：" + str(x)。`, `"${text.trim()}": Python cannot join text and a number with + (TypeError). Turn the number into text with str( ) first, like "Answer: " + str(x).`));
          }
          // list + list：接起來（JavaScript 的 + 會變成文字）
          if (e.op == '+' && (ta == 'list' || tb == 'list')) {
            wrap(from, to, '__ladd(', ')');
            ops.set(at[0], ', ');
            break;
          }
          if (e.op == '*' && (ta == 'str' || tb == 'str' || ta == 'list' || tb == 'list')) {
            wrap(from, to, '__smul(', ')');
            ops.set(at[0], ', ');
            break;
          }
          if (['==', '!=', '<', '<=', '>', '>=', 'in', 'notin'].includes(e.op)) {
            wrap(from, to, `__chain(${i}, `, ')');
            at.forEach((k, j) => ops.set(k, j == 0 ? `, ${JSON.stringify(e.op)}, ` : ''));
            break;
          }
          const helper = ({ '/': '__pydiv', '//': '__fdiv', '%': '__pymod' } as Record<string, string>)[e.op];
          if (helper) {
            wrap(from, to, helper + '(', `, ${i})`);
            ops.set(at[0], ', ');
          }
          if (e.op == '**') {
            wrap(from, to, '__pow(', ')');
            ops.set(at[0], ', ');
          }
          break;
        }
        case 'chain': {
          e.items.forEach(visit);
          const [from, to] = span(e);
          wrap(from, to, `__chain(${i}, `, ')');
          // 符號的 token：每個符號 1 個（in、<、>）或 2 個（<=、not in）
          const at = marks.get(e) ?? [];
          let k = 0;
          e.ops.forEach(op => {
            const n = op == 'notin' || op.length == 2 ? 2 : 1;
            for (let j = 0; j < n; j++) ops.set(at[k + j], j == 0 ? `, ${JSON.stringify(op)}, ` : '');
            k += n;
          });
          break;
        }
        case 'not': {
          visit(e.a);
          const [, to] = span(e);
          ops.set(marks.get(e)![0], '!(');
          add(post, to - 1, { len: 0, s: ')' });
          break;
        }
        case 'brace': {
          e.items.forEach(visit);
          const at = marks.get(e);
          if (at) {
            ops.set(at[0], '{__brace: [');
            ops.set(at[1], ']}');
          }
          break;
        }
        case 'idx': {
          visit(e.obj);
          visit(e.index);
          const [open, close] = marks.get(e) ?? [];
          if (open == null) break;
          const blank = () => { for (let k = open + 1; k <= close; k++) ops.set(k, ''); };
          // tuple 的 t[0]、t[1]：一筆 pair 的 first、second
          const tf = tupleField(e, map);
          if (tf) {
            if (e.obj.t == 'var') ops.set(span(e.obj)[0], e.obj.name);
            ops.set(open, '.' + tf.name);
            blank();
            break;
          }
          if (e.obj.t == 'var' && structOf(e.obj, map) && e.index.t == 'num') fail(t(`「${text.trim()}」：tuple 只有 [0]、[1] 兩個。`, `"${text.trim()}": a tuple has only [0] and [1].`));
          // heapq：只能看 h[0]（最小的）
          if (e.obj.t == 'var' && this.vars.type_var_list.pq.includes(e.obj.name)) {
            if (!(e.index.t == 'num' && Number(e.index.v) == 0)) fail(t(`「${text.trim()}」：heapq 只能看 ${e.obj.name}[0]（最小的那一個），其他位置的順序是亂的。`, `"${text.trim()}": with heapq you can only look at ${e.obj.name}[0] (the smallest).`));
            ops.set(span(e.obj)[0], `__pqtop(${e.obj.name}, ${JSON.stringify(e.obj.name)}, ${i})`);
            ops.set(open, '');
            blank();
          }
          break;
        }
        case 'slice': {
          visit(e.obj);
          [e.start, e.stop, e.step].forEach(x => x && visit(x));
          const at = marks.get(e)!;
          const [from] = span(e.obj);
          const close = at[at.length - 1];
          if (e.obj.t == 'var') ops.set(from, e.obj.name);
          add(pre, from, { len: close + 1 - from, s: '__slice(' });
          const parts = [e.start, e.stop, e.step];
          ops.set(at[0], `, ${i}, ${parts[0] ? '' : 'null'}`);
          for (let j = 1; j < at.length - 1; j++) ops.set(at[j], `, ${parts[j] ? '' : 'null'}`);
          ops.set(close, ')');
          break;
        }
        case 'method': {
          visit(e.obj);
          e.args.forEach(visit);
          const [dot, nm, lp, rp] = marks.get(e)!;
          const [from] = span(e.obj);
          add(pre, from, { len: rp + 1 - from, s: '__pm(' });
          ops.set(dot, ', ');
          ops.set(nm, JSON.stringify(e.name));
          ops.set(lp, `, ${i}${e.args.length ? ', ' : ''}`);
          break;
        }
        case 'call': {
          e.args.forEach(visit);
          // str(6 / 2) 是 "3.0"：小數要讓 __tostr 知道
          if (e.fn == 'tostr' && e.args[0] && isFloatExpr(e.args[0], map, this.modules)) ops.set(span(e)[1] - 1, ', true)');
          break;
        }
        case 'fcall': e.args.forEach(visit); break;
        case 'field': visit(e.obj); break;
        case 'neg': visit(e.a); break;
      }
    };
    visit(root);
  }

  private expr(text: string, i: number, condition = false): string {
    if (!this.py) text = rowMethods(text);
    const tokens = tokenize(text);
    /** m.count(k) 的 )：要補上鍵的型別 */
    const mapCountClose = new Map<number, string>();
    const div = this.rewrites(text, i);
    // 每個 [ 是哪一種：清單的一項、二維清單的第一個／第二個 [ 、一般的中括號
    const stack: ('item' | 'cell1' | 'cell2' | 'raw')[] = [];
    let secondBracket = false;
    let out = '';
    let prevWord = false;
    for (let k = 0; k < tokens.length; k++) {
      const t = tokens[k];
      let word = t.type != 'op';
      let piece = t.text;
      /** s.top()、s.substr(1, 2) 這種寫法：「名稱 . 函式 (」變成 __method(名稱, …, 後面的引數和 ) 照原樣 */
      let skip = 0;
      const method = tokens[k + 2];
      // ::a → 全域的 a（main 裡同名的 a 蓋住了它，要透過 __GL 拿）
      if (t.text == ':' && tokens[k + 1]?.text == ':' && tokens[k + 2]?.type == 'name') {
        piece = `__GL[${JSON.stringify(tokens[k + 2].text)}]`;
        word = true;
        skip = 2;
      }
      else
      if (!this.py && t.type == 'name' && this.isVar(t.text) && tokens[k + 1]?.text == '.' && method?.type == 'name' && tokens[k + 3]?.text == '(') {
        const ty = this.vars.type_var_list;
        const kind = ty.stack.includes(t.text) ? 'stack' : ty.queue.includes(t.text) ? 'queue' : ty.text.includes(t.text) ? 'string'
          : ty.map.includes(t.text) ? 'map' : ty.set.includes(t.text) ? 'set' : ty.pq.includes(t.text) ? 'pq' : 'vector';
        // m.count(k)：要知道鍵的型別（放在第二個引數後面）
        if (kind == 'map' && method.text == 'count') {
          piece = `__method(${t.text}, ${JSON.stringify(t.text)}, ${i}, "count", "map", `;
          // 引數照原樣，最後補上鍵的型別：找配對的 )
          let depth = 0;
          for (let j = k + 3; j < tokens.length; j++) {
            if (tokens[j].text == '(') depth++;
            else if (tokens[j].text == ')' && --depth == 0) { mapCountClose.set(j, t.text); break; }
          }
        }
        else piece = `__method(${t.text}, ${JSON.stringify(t.text)}, ${i}, ${JSON.stringify(method.text)}, ${JSON.stringify(kind)}${tokens[k + 4]?.text == ')' ? '' : ', '}`;
        skip = 3;
      }
      else if (mapCountClose.has(k)) {
        piece = `, ${this.mapDesc(mapCountClose.get(k)!)})`;
      }
      else if (t.type == 'name' && this.isMap(t.text) && tokens[k + 1]?.text == '[') {
        piece = `__mget(${t.text}, ${JSON.stringify(t.text)}, ${i}, ${this.mapDesc(t.text)}, `;
      }
      // {a, b}：一整筆 pair / struct（放進去的時候照欄位變成一筆，見 __rec）
      else if (t.text == '{') {
        piece = '{__brace: [';
      }
      else if (t.text == '}') {
        piece = ']}';
      }
      else if (t.type == 'name' && this.isVar(t.text) && tokens[k + 1]?.text == '[') {
        piece = this.isCell(tokens, k + 1)
          ? `__at2(${t.text}, ${JSON.stringify(t.text)}, ${i}, `
          : `__at(${t.text}, ${JSON.stringify(t.text)}, ${i}, `;
      }
      else if (t.type == 'name' && isFunc(t.text) && !this.isVar(t.text) && tokens[k + 1]?.text == '(') {
        piece = this.py ? PY_FUNCTIONS[t.text] : FUNCTIONS[t.text];
      }
      // 有回傳值的模組寫在算式裡：找最大(x, y) → __mod2(x, y)
      else if (t.type == 'name' && !this.isVar(t.text) && tokens[k + 1]?.text == '(' && this.modules.some(m => m.name == t.text && m.returns)) {
        // 每個積木一個版本（__mod2_at7），執行時才記得是哪個積木執行了模組（第四步左邊標出來）
        const k = this.modules.findIndex(m => m.name == t.text) + 1;
        this.callHelpers.add(`${k}:${i}`);
        piece = `__mod${k}_at${i}`;
      }
      else if (t.text == '[') {
        if (secondBracket) {
          // 表[a][b] 的第二個 [：前面已經寫了「, (」
          secondBracket = false;
          stack.push('cell2');
          piece = '';
        }
        else {
          const isItem = tokens[k - 1]?.type == 'name' && this.isVar(tokens[k - 1].text);
          stack.push(!isItem ? 'raw' : this.isCell(tokens, k) ? 'cell1' : 'item');
          piece = isItem ? '(' : '[';
        }
      }
      else if (t.text == ']') {
        const kind = stack.pop();
        piece = kind == 'cell1' ? '), (' : kind == 'raw' || kind == null ? ']' : '))';
        if (kind == 'cell1') secondBracket = true;
      }
      // C++ 的整數除法：a / b → __idiv(a, b, 積木編號)；Python 換掉的 token
      if (div.ops.has(k)) piece = div.ops.get(k)!;
      // 包起來的開頭（外層的先寫）；用掉的 token 上如果有結尾，也要補上（裡層的先寫）
      const opens = (div.pre.get(k) ?? []).sort((a, b) => b.len - a.len).map(x => x.s).join('');
      let closes = '';
      for (let j = k; j <= k + skip; j++) closes += (div.post.get(j) ?? []).sort((a, b) => a.len - b.len).map(x => x.s).join('');
      piece = opens + piece + closes;
      // 前面是名稱（例如 and）、這裡包了起來（例如 __d(）：中間要空一格，不然會黏成 and__d(
      out += ((word || opens != '') && prevWord ? ' ' : '') + piece;
      prevWord = word && closes == '';
      k += skip;
    }
    // 長度( )、項目編號( )、包含( ) 要把積木編號傳進去，錯誤時才能標出積木
    out = out.replace(new RegExp(`__(${HELPERS})\\(`, 'g'), `__$1_${i}(`);
    if (this.py) out = pyLogic(out);
    // 用到 長度( ) 這些函式：這個積木要有自己的一份（見 program）
    if (FUNC_CALL(i).test(out)) this.funcHelpers.add(i);
    return condition ? toCondition(out) : out;
  }

  /** 積木內容寫錯（程式看不懂）時，指出是哪一個積木 */
  private checkSyntax(node: FlowNode, code: string) {
    if (!syntaxOk(code)) {
      this.fail(label(node) + t(' 的寫法程式看不懂：請檢查變數名稱有沒有打錯、括號和引號有沒有成對。', ' cannot be read. Check the variable names, and check that ( ) and " " come in pairs.'), node);
    }
  }

  /** 不是「結束」卻沒有往下接的箭頭 */
  private noNext(node: FlowNode): never {
    this.fail(label(node) + t(' 後面沒有接箭頭：每個積木都要用箭頭接到下一個積木，最後接到「結束」。', ' has no arrow to the next block. Every block needs an arrow to the next block. The last one goes to "End".'), node);
  }

  /** 把 value 存進 target（變數或 清單[第幾項]），依型別檢查 */
  private assign(target: string, value: string, i: number) {
    // ::a：全域的 a
    const scoped = scopedName(target);
    if (scoped != null) {
      const g = this.vars.globalVars;
      const conv = g?.type_var_list.text.includes(scoped) ? '__text'
        : (g?.longs ?? []).includes(scoped) ? '__long' : (g?.floats ?? []).includes(scoped) ? '__num' : '__int';
      return `__GL[${JSON.stringify(scoped)}] = ${conv}(${value}, ${i}, ${JSON.stringify(target.trim())});\n`;
    }
    // C++ 的指標：p、*pp（放指標）、p->next（指標欄位）、p->val（一般欄位）
    const pt = getTarget() == 'cpp' ? ptrTarget(this.vars, target) : null;
    if (pt) {
      const name = JSON.stringify(target.trim());
      const conv = !('ptr' in pt)
        ? `${pt.field.type == '文字' ? '__text' : pt.field.float ? '__num' : '__int'}(${value}, ${i}, ${name})`
        : pt.ptr.s == INT_PTR ? `__iptr(${value}, ${i}, ${name}, ${pt.ptr.level})`
        : pt.ptr.level == 1 ? `__ptr(${value}, ${i}, ${name}, ${JSON.stringify(pt.ptr.s)})` : `__pref(${value}, ${i}, ${name}, ${JSON.stringify(pt.ptr.s)})`;
      // *pp = 值：存到 pp 指到的那個指標
      if (parseExpr(target).t == 'deref') return `__put(${this.expr(target.trim().replace(/^\*/, ''), i)}, ${i}, ${name}, ${conv});\n`;
      return `${this.expr(target, i)} = ${conv};\n`;
    }
    // struct 的欄位：e.from、edges[i].w（照欄位的型別檢查）
    const field = splitField(target);
    if (field) return `${this.expr(field.base, i)}.${field.field} = ${this.fieldValue(target, value, i)};\n`;
    // 二維清單的一格：表[a][b]
    const cell = splitTarget(target);
    if (cell && cell.indexes.length == 2 && this.isVar(cell.name)) {
      return `__set2(${cell.name}, ${JSON.stringify(cell.name)}, ${i}, (${this.expr(cell.indexes[0], i)}), (${this.expr(cell.indexes[1], i)}), ${this.item(cell.name, value, i)});\n`;
    }
    const item = listItemTarget(target);
    if (item && this.py && this.vars.type_var_list.text.includes(item.list)) {
      throw new FlowError(this.where(t(`「${target.trim()}」：Python 的字串（str）不能只改其中一個字，可以用切片和 + 接成新的字串。`, `"${target.trim()}": in Python you cannot change one letter of a str. Make a new string with slices and +.`)), i);
    }
    // C++ 的 s[i] = 'x'：換掉文字裡的一個字
    if (item && getTarget() == 'cpp' && this.vars.type_var_list.text.includes(item.list)) {
      return `${item.list} = __setch(${item.list}, ${JSON.stringify(item.list)}, ${i}, (${this.expr(item.index, i)}), ${value});\n`;
    }
    // map 的一格：m[k] = v（沒有這個鍵就新增）
    if (item && this.isMap(item.list)) {
      return `__mset(${item.list}, ${JSON.stringify(item.list)}, ${i}, ${this.mapDesc(item.list)}, (${this.expr(item.index, i)}), ${this.item(item.list, value, i)});\n`;
    }
    // 文字、數字變數接 [ ] 也交給 __set，執行時會說明為什麼不行
    if (item && this.isVar(item.list)) {
      return `__set(${item.list}, ${JSON.stringify(item.list)}, ${i}, (${this.expr(item.index, i)}), ${this.item(item.list, value, i)});\n`;
    }
    const { number, text } = this.vars.type_var_list;
    const name = JSON.stringify(target);
    if (number.includes(target)) return `${target} = ${this.numConv(target)}(${value}, ${i}, ${name});\n`;
    if ((this.vars.chars ?? []).includes(target)) return `${target} = __char(${value}, ${i}, ${name});\n`;
    if (text.includes(target)) return `${target} = __text(${value}, ${i}, ${name});\n`;
    if (this.py && (this.isList(target) || this.isGrid(target))) {
      const holds = this.vars.var_list.value[this.vars.var_list.name.indexOf(target)];
      const sname = findStruct(holds) ? JSON.stringify(holds) : 'null';
      return `${target} = ${this.isGrid(target) ? '__pygrid' : '__pylist'}(${value}, ${i}, ${name}, ${JSON.stringify(elemCppType(holds))}, ${sname});\n`;
    }
    if (this.isList(target)) return `${target} = __list(${value}, ${i}, ${name});\n`;
    if (this.vars.type_var_list.record.includes(target)) return `${target} = __rec(${value}, ${i}, ${name}, ${JSON.stringify(this.vars.var_list.value[this.vars.var_list.name.indexOf(target)])});\n`;
    return `${target} = ${value};\n`;
  }

  /** 要存進 struct 欄位的值：int 去掉小數、float 要是數字、string 變成文字 */
  private fieldValue(target: string, value: string, i: number) {
    const f = fieldOf(parseExpr(target) as Expr & { t: 'field' }, varInfoMap(this.vars));
    const name = JSON.stringify(target.trim());
    if (f?.type == '文字') return `__text(${value}, ${i}, ${name})`;
    return `${isCode() && f && !f.float ? (this.py ? '__pyint' : '__int') : '__num'}(${value}, ${i}, ${name})`;
  }

  /** 用到 長度( )、項目編號( )、包含( ) 的積木編號 */
  private funcHelpers = new Set<number>();

  toCode(node: FlowNode): CodeResult {
    const i = this.gid(node);
    const update = 'Update_output(' + i + ', ' + this.varStr + ');\n';
    const expr = (text: string, condition = false) => {
      const js = this.expr(text, i, condition);
      if (FUNC_CALL(i).test(js)) this.funcHelpers.add(i);
      return js;
    };
    switch (node.figure) {
      case 'Circle':
        if (this.sheet > 0) {
          // 模組：一個 JavaScript 函式，參數就是模組的參數；一直執行自己停不下來時要提醒
          const m = this.modules[this.sheet - 1];
          const name = JSON.stringify(m.name);
          if (node.text == '開始') {
            const head = `function __mod${this.sheet}(${this.params.map(p => p.name).join(', ')}){\n`
              + `if (arguments.length != ${this.params.length}) __err('argCount', ${i}, { name: ${name}, got: arguments.length, n: ${this.params.length} });\n`
              // 傳進來的值照參數的型別檢查
              + this.params.map(p => (p.type == '指標'
                ? `${p.name} = __ptr(${p.name}, ${i}, ${JSON.stringify(p.name)}, ${JSON.stringify(p.to ?? '')});\n`
                : `${p.name} = ${p.type == '文字' ? '__text' : this.numConv(p.name)}(${p.name}, ${i}, ${JSON.stringify(p.name)});\n`)).join('')
              // 區域變數：每次執行模組都重新從初始值開始（遞迴時每一層有自己的一份）
              + this.locals.map(v => `var ${v.name.trim()} = ${initialValue(this.vars, v.name.trim(), v.init)};\n`).join('')
              + 'var __ret;\n';
            // Scratch：模組裡的「主流程的a」透過 __G 讀寫主流程的 a（參數 a 把它蓋住了，直接寫 a 拿不到）
            const open = this.globalRefs ? 'with (__G) {\n' : '';
            // 這一層的參數和區域變數：第四步每個模組分開列出來（遞迴時每一層各一份）
            const own = [...this.params.map(p => p.name), ...this.locals.map(v => v.name.trim())];
            const loopVars = forLoopVars(this.nodes);
            const frame = `__frames.push({ sheet: ${this.sheet}, get: function () { var o = {${own.map(n => JSON.stringify(n) + ': ' + n).join(', ')}}; ${loopVars.map(n => `if (typeof ${n} != 'undefined') o[${JSON.stringify(n)}] = ${n};`).join(' ')} return o; } });\n`;
            return { code: head + frame + open + `if (++__depth > ${this.py ? 3000 : 500}) __err('tooDeep', ${i}, {});\ntotal_step ++;\n` + update, next: this.nextOf(node) };
          }
          // 有回傳值的模組：走到結束時一定要已經「回傳」過
          const check = m.returns ? `if (__ret === undefined) __err('noReturn', ${i}, { name: ${name} });\n` : '';
          return { code: 'total_step ++;\n' + update + check + '__depth--;\n__frames.pop();\nreturn __ret;\n' + (this.globalRefs ? '}\n' : '') + '}\n', next: undefined };
        }
        if (node.text == '開始') {
          return { code: 'function flowchart_code(){\n' + this.mainPrelude + update, next: this.nextOf(node) };
        }
        return { code: 'total_step ++;\n' + update + '}\n', next: undefined };
      case 'Function': {
        // 執行模組：先標出這個積木，再跳進模組的流程圖；引數照參數的型別檢查
        const call = parseCall(node.text);
        const k = call ? this.modules.findIndex(m => m.name == call.name) : -1;
        if (!call || k < 0) {
          this.fail(t(`${label(node)} 要執行的模組「${call?.name ?? node.text}」不存在：請雙擊這個積木重新選一個模組。`, `${label(node)} runs the module "${call?.name ?? node.text}", but it does not exist. Double-click the block and choose a module.`), node);
        }
        const m = this.modules[k];
        if (call.args.length != m.params.length) {
          this.fail(t(`${label(node)} 的參數個數不對：模組「${m.name}」要 ${m.params.length} 個參數。請雙擊這個積木重新填。`, `${label(node)} has the wrong number of values. The module "${m.name}" needs ${m.params.length}. Double-click the block to fix it.`), node);
        }
        // 型別在模組的「開始」檢查；有回傳值也沒關係，不用就丟掉
        // __stack 記住現在是從哪個積木執行進來的（第四步左邊標出來）
        const code = `__stack.push(${i});\n__mod${k + 1}(${call.args.map(a => `(${expr(a)})`).join(', ')});\n__stack.pop();\n`;
        this.checkSyntax(node, code);
        return { code: 'total_step ++;\n' + update + code, next: this.nextOf(node) };
      }
      case 'Parallelogram': {
        const parts = node.text.split(' ');
        let code: string;
        if (parts[0].includes('輸入') && this.py) {
          const v = parts.slice(1).join(' ').trim();
          if (!v) this.fail(label(node) + t(' 沒有寫要存到哪個變數。', ' needs a variable name.'), node);
          code = this.pyInput(node, v, i);
        }
        else if (!parts[0].includes('輸入') && this.py) {
          const out = splitOutput(parts.slice(1).join(' ').trim());
          code = this.pyOutput(out.what, i, out.noNewline);
        }
        else if (parts[0].includes('輸入')) {
          const v = parts.slice(1).join(' ').trim();
          if (!v) this.fail(label(node) + t(' 沒有寫要存到哪個變數。', ' needs a variable name.'), node);
          code = this.cppInput(node, v, i);
        }
        else {
          const what = parts.slice(1).join(' ').trim();
          // 輸出整個 stack：跟 C++ 一樣從頂端（最後放進去的）開始一個一個拿出來
          const shown = this.containerKind(what) == 'stack' || this.containerKind(what) == 'pq' ? `${what}.slice().reverse()` : expr(what);
          code = 'output_result += (__show(' + shown + ') + "\\n");\n';
        }
        this.checkSyntax(node, code);
        return { code: code + 'total_step ++;\n' + update, next: this.nextOf(node) };
      }
      case 'Diamond': {
        const cond = expr(node.text, true);
        this.checkSyntax(node, 'return (' + cond + ');');
        this.ifDepth++;
        let ie: CodeResult, el: CodeResult;
        try {
          ie = this.branch(node, t => t.includes('true') || t.includes('真'), '真');
          el = this.branch(node, t => t.includes('false') || t.includes('假'), '假');
        }
        finally {
          this.ifDepth--;
        }
        const code = 'if(' + cond + '){\n' + update + ie.code
          + '}else{\n' + update + el.code + '}\n';
        const next = ie.next ?? (ie.jumps ? el.next : undefined);
        return { code: code + 'total_step ++;\n', next, jumps: !next && ie.jumps && el.jumps };
      }
      case 'For_Loop': {
        // Python 的 for i in range(n)、for x in a
        const py = this.py ? pyFor(node.text) : null;
        if (py) return this.pyForLoop(node, py, i, update);
        if (this.py && !node.text.trim().endsWith('次')) {
          this.fail(t(`${label(node)} 的寫法看不懂：Python 的 for 迴圈寫成「for i in range(n)」「for i in range(1, n + 1)」或「for x in a」。`, `${label(node)} cannot be read. A Python for loop looks like "for i in range(n)", "for i in range(1, n + 1)" or "for x in a".`), node);
        }
        // C++ 的 for (int i = 0; i < n; i++)
        const header = splitFor(node.text);
        if (header) return this.forLoop(node, header, i, update);
        const times = '__count(' + expr(node.text.substring(0, node.text.length - 1)) + ', ' + i + ')';
        this.checkSyntax(node, 'return (' + times + ');');
        const c = 'counter' + i;
        let code = 'for(let ' + c + '=0; ' + c + '<' + times + ';' + c + '++){\ntotal_step ++;' + update;
        const l = this.loop(node, '進入迴圈', '離開迴圈');
        // 所有迴圈加起來跑太多次：多半是停不下來，直接告訴學生（不要悄悄停掉，答案會錯得莫名其妙）
        code += `if(--__loopTrap < 0) __err('tooManyLoops', ${i}, {});\n` + l.code + '\n}\n';
        code += 'total_step ++;' + update;
        return { code, next: l.next };
      }
      case 'While_Loop': {
        // 一直輸入到沒有資料：還有資料就讀一筆、做一輪；測資用完就離開（C++ 的 while (cin >> a)）
        const ev = eofVar(node.text);
        if (ev != null) {
          if (!isCode()) this.fail(t(`${label(node)}：「一直輸入到沒有資料」只有 C++、Python 能用。`, `${label(node)}: "Input until there is no more data" works only in C++ and Python.`), node);
          // Python 一次讀一行（一行可以有好幾個值）；C++ 一個一個讀，讀到一半沒資料了也是離開（cin >> a >> b 讀不到 b 是 false）
          const reads = this.py ? [this.pyInput(node, ev, i)] : splitArgs(ev).map(v => this.cppInput(node, v, i));
          reads.forEach(r => this.checkSyntax(node, r));
          let code = 'while(true){\n' + reads.map(r => 'if(__NO_INPUT || !input_list.length) break;\n' + r).join('') + 'total_step ++;' + update;
          const l = this.loop(node, '假', '真');
          code += `if(--__loopTrap < 0) __err('tooManyLoops', ${i}, {});\n` + l.code + '\n}\n';
          code += 'total_step ++;' + update;
          return { code, next: l.next };
        }
        const cond = expr(node.text, true);
        this.checkSyntax(node, 'return (' + cond + ');');
        // 條件成立才執行：while (條件)；達成條件就離開（重複直到）：while (!條件)
        const whileMode = isWhileMode(node);
        let code = (whileMode ? 'while((' : 'while(!(') + cond + ')){\ntotal_step ++;' + update;
        const l = whileMode ? this.loop(node, '真', '假') : this.loop(node, '假', '真');
        code += `if(--__loopTrap < 0) __err('tooManyLoops', ${i}, {});\n` + l.code + '\n}\n';
        code += 'total_step ++;' + update;
        return { code, next: l.next };
      }
      case 'Rectangle': {
        const { target, action, index, index2, expr: rest } = splitRectangle(node.text);
        // break：跳出最近的迴圈；continue：直接進入下一輪（後面不接箭頭）
        if (action == '跳出' || action == '下一輪') {
          if (this.loopDepth == 0) {
            this.fail(t(`${label(node)} 只能用在迴圈裡面：用判斷接到它，例如「找到了 → 真 → break」。`, `${label(node)} can only be used inside a loop. Connect it from a decision, like "found → Yes → break".`), node);
          }
          return { code: 'total_step ++;\n' + update + (action == '跳出' ? 'break;\n' : 'continue;\n'), next: undefined, jumps: true };
        }
        this.checkLoopVarChange(node, splitTarget(target)?.name ?? target);
        // Python：[0] * n 建立 n 格的 list（可以建立很多次）
        if (this.py && action == '建立' && !index2) {
          if (!this.isList(target)) this.fail(t(`${label(node)}：「${target}」不是 list。`, `${label(node)}: "${target}" is not a list.`), node);
          const holds = this.vars.var_list.value[this.vars.var_list.name.indexOf(target)];
          const code = `${target} = __pyfill(${JSON.stringify(target)}, ${i}, (${expr(index)}), ${holds == '文字' ? '""' : holds == '小數' ? '0.0' : '0'}, ${JSON.stringify(structNameOf(this.vars, target) ?? null)});\n`;
          this.checkSyntax(node, code);
          return { code: code + 'total_step ++;' + update, next: this.nextOf(node) };
        }
        // Python：小數存進 int 變數（6 / 2 是 3.0，不是 3）
        if (this.py && action == '設為' && !node.data && this.isIntVar(target) && isFloatExpr(parseExpr(rest), varInfoMap(this.vars), this.modules)) {
          this.fail(pyFloatToInt(target, rest.trim()), node);
        }
        // 建立 array：要在最外層（C++ 在大括號裡宣告的 array，出了大括號就不能用）
        if (action == '建立' && !index2) {
          if (!this.isFixed(target) || !(this.vars.flowSized ?? []).includes(target)) {
            this.fail(t(`${label(node)}：「${target}」不是「在流程圖中建立」的 array。請到第三步把它的大小改成「流程圖中建立」。`, `${label(node)}: "${target}" is not an array made in the flowchart. Change its size to "made in the flowchart" in step 3.`), node);
          }
          if (this.loopDepth > 0 || this.ifDepth > 0) {
            this.fail(t(`${label(node)} 要放在最外層，不能在判斷或迴圈裡面：C++ 的 array 在大括號裡宣告，出了大括號就不能用。`, `${label(node)} must be at the top level, not inside a decision or a loop. In C++ an array declared inside braces cannot be used outside them.`), node);
          }
        }
        const value = (node.data || '') + '(' + expr(rest.split('(取')[0]) + ')';
        if (action == '回傳') {
          // 回傳：只能在有回傳值的模組裡，而且後面直接接「結束」（回傳完就離開模組）
          const m = this.modules[this.sheet - 1];
          if (!m?.returns) this.fail(t(`${label(node)}：只有「有回傳值」的模組裡才能用「回傳」。`, `${label(node)}: "Return" can only be used in a module that returns a value.`), node);
          const next = this.nextOf(node);
          if (next && !(next.figure == 'Circle' && next.text == '結束')) {
            this.fail(t(`${label(node)} 後面要直接接「結束」：回傳之後就離開模組，後面的積木不會做。`, `${label(node)} must go straight to "End". After returning, the module stops.`), node);
          }
          const conv = m.returns == '文字' ? '__text' : this.py ? (m.returnsFloat ? '__num' : '__pyint') : getTarget() == 'cpp' && m.returnsLong ? '__long' : getTarget() == 'cpp' && !m.returnsFloat ? '__int' : '__num';
          const code = `__ret = ${conv}(${value}, ${i}, ${JSON.stringify(t('回傳值', 'return value'))});\n`;
          this.checkSyntax(node, code);
          return { code: code + 'total_step ++;' + update, next };
        }
        const name = JSON.stringify(target);
        // C++ 的 delete p：p 指到的那一筆標成已經 delete（之後再用會出錯）
        if (action == '釋放') {
          const code = `__free(${expr(target)}, ${i}, ${name});\n`;
          this.checkSyntax(node, code);
          return { code: code + 'total_step ++;' + update, next: this.nextOf(node) };
        }
        const kind = this.containerKind(target);
        // array 大小固定；stack、queue 只能 push、pop（積木是用對話框選的，這裡擋舊作品或型別改過的情況）
        if (this.isFixed(target) && ['加入', '插入', '刪除', '清空'].includes(action)) {
          this.fail(t(`${label(node)}：「${target}」是 array，大小是固定的，不能加入、插入或刪除，只能替換某一格。`, `${label(node)}: "${target}" is an array with a fixed size. You cannot add, insert or delete. You can only change one item.`), node);
        }
        // set：insert（放入）、erase（刪除）、clear；map：m[k] = v（替換）、erase、clear
        const okActions: Record<string, string[]> = { stack: ['放入', '取出'], queue: ['放入', '取出'], pq: ['放入', '取出'], set: ['放入', '刪除', '清空'] };
        if (kind && !okActions[kind].includes(action)) {
          this.fail(t(`${label(node)}：「${target}」是 ${kind == 'pq' ? 'priority_queue' : kind}，不能這樣改。請雙擊積木重新選。`, `${label(node)}: "${target}" is a ${kind == 'pq' ? 'priority_queue' : kind}. It cannot change this way. Double-click the block to choose again.`), node);
        }
        if (this.isMap(target) && !['替換', '刪除', '清空'].includes(action)) {
          this.fail(t(`${label(node)}：「${target}」是 map，只能設定某個鍵的值、刪除某個鍵、全部清空。請雙擊積木重新選。`, `${label(node)}: "${target}" is a map. You can set the value of a key, erase a key, or clear it. Double-click the block to choose again.`), node);
        }
        // Python 的 list 就是 stack：a.pop() 拿掉最後一個
        if (this.py && !kind && action == '取出' && this.isList(target)) {
          const code = `__pop(${target}, ${name}, ${i}, "stack");\n`;
          return { code: code + 'total_step ++;' + update, next: this.nextOf(node) };
        }
        if (!kind && (action == '放入' || action == '取出')) {
          this.fail(t(`${label(node)}：「${target}」不是 stack 或 queue，不能 push、pop。請雙擊積木重新選。`, `${label(node)}: "${target}" is not a stack or queue, so it cannot push or pop. Double-click the block to choose again.`), node);
        }
        // 二維 vector 的某一列：g[u] 加入 v（鄰接串列）
        const row = action == '加入' ? listItemTarget(target) : null;
        if (row && this.isGrid(row.list)) {
          const code = `__push(${expr(target)}, ${name}, ${i}, ${this.item(row.list, value, i)});\n`;
          this.checkSyntax(node, code);
          return { code: code + 'total_step ++;' + update, next: this.nextOf(node) };
        }
        const pqMin = this.vars.type_var_list.pqMin.includes(target);
        const code = kind == 'set' && action == '放入' ? `__sins(${target}, ${name}, ${i}, ${this.item(target, value, i)});\n`
          : kind == 'pq' && action == '放入' ? `__pqpush(${target}, ${name}, ${i}, ${this.item(target, value, i)}, ${pqMin});\n`
          : (kind == 'set' || this.isMap(target)) && action == '刪除' ? `__erase(${target}, ${name}, ${i}, ${this.isMap(target) ? this.mapDesc(target) : 'null'}, (${expr(index)}));\n`
          : action == '排序' && index2 && sortKeyExpr(index2) ? `__sort(${target}, ${name}, ${i}, ${index ? `(${expr(index)})` : 'null'}, null, ${rest == '由大到小'}, ${this.sortKeyFn(target, sortKeyExpr(index2)!, i)});\n`
          : action == '排序' ? `__sort(${target}, ${name}, ${i}, ${index ? `(${expr(index)})` : 'null'}, ${index2 ? JSON.stringify(parseSortKeys(index2).map(k => [k.field, k.desc])) : 'null'}, ${rest == '由大到小'});\n`
          : action == '放入' ? `__push(${target}, ${name}, ${i}, ${this.item(target, value, i)});\n`
          : action == '取出' ? `__pop(${target}, ${name}, ${i}, ${JSON.stringify(kind)});\n`
          : action == '加入' ? `__push(${target}, ${name}, ${i}, ${this.item(target, value, i)});\n`
          : action == '插入' ? `__insert(${target}, ${name}, ${i}, (${expr(index)}), ${this.item(target, value, i)});\n`
          : action == '刪除' ? `__remove(${target}, ${name}, ${i}, (${expr(index)}));\n`
          : action == '清空' ? `__clear(${target}, ${name}, ${i});\n`
          // 二維清單設定大小：每一格放 0（裝文字的放空的文字）
          : action == '建立' && !index2 ? `${target} = __newArr(${target}, ${name}, ${i}, (${expr(index)}), ${JSON.stringify(structNameOf(this.vars, target) ?? null)});\n`
          : action == '建立' ? `${target} = __grid(${name}, ${i}, (${expr(index)}), (${expr(index2)}), ${this.gridHoldsText(target) ? '""' : '0'}, ${JSON.stringify(structNameOf(this.vars, target) ?? null)});\n`
          : this.assign(action == '替換' ? `${target}[${index}]${index2 ? `[${index2}]` : ''}` : target, value, i);
        this.checkSyntax(node, code);
        return { code: code + 'total_step ++;' + update, next: this.nextOf(node) };
      }
      default:
        return { code: '', next: undefined };
    }
  }

  private nextOf(node: FlowNode, pred: (text: string) => boolean = () => true) {
    const link = this.diagram.links.find(l => l && l.from == this.idx(node) && pred(l.text));
    return link ? this.nodes[link.to] ?? undefined : undefined;
  }

  private linksInto(node: FlowNode | undefined, from: FlowNode) {
    return entriesInto(this.diagram, node, from);
  }

  /** Python 排序的 key=lambda x: …：x 是 list 的每一項（照 list 裝的東西決定型別） */
  private sortKeyFn(list: string, key: string, i: number): string {
    const holds = this.vars.var_list.value[this.vars.var_list.name.indexOf(list)];
    const as: { type: VarType; init: string; float?: boolean } = findStruct(holds) ? { type: '結構', init: holds } : holds == '文字' ? { type: '文字', init: '' } : { type: '數字', init: '0', float: holds == '小數' };
    // x 跟變數表的 x 同名時，lambda 裡的 x 是每一項
    const saved = this.vars;
    this.vars = { ...saved, type_var_list: mapTypes(saved.type_var_list, l => l.filter(n => n != 'x')) };
    try {
      return this.withLoopVar('x', () => `function (x) { return (${this.expr(key, i)}); }`, as);
    }
    finally {
      this.vars = saved;
    }
  }

  /** 變數的型別（Python 的 input、print 用）：變數表選的型別 */
  private kindOf(name: string): VarType | null {
    const ty = this.vars.type_var_list;
    return ty.number.includes(name) ? '數字' : ty.text.includes(name) ? '文字' : ty.grid.includes(name) ? '二維清單' : ty.array.includes(name) ? '清單'
      : ty.map.includes(name) ? '對應表' : ty.set.includes(name) ? '集合' : ty.pq.includes(name) ? '優先佇列小' : ty.queue.includes(name) ? '佇列'
      : ty.record.includes(name) ? '結構' : null;
  }

  /** 容器裡裝的東西（Python 的 input 用）：int、float、str；裝 tuple 的回傳 null */
  private pyElem(name: string): 'int' | 'float' | 'str' | null {
    const holds = this.vars.var_list.value[this.vars.var_list.name.indexOf(name)];
    if (findStruct(holds)) return null;
    return holds == '文字' ? 'str' : holds == '小數' ? 'float' : 'int';
  }

  /** C++ 和積木的「輸入」：讀一筆存進 v（變數、清單的一項、二維清單的一格、struct 的欄位⋯）；回傳 JavaScript */
  private cppInput(node: FlowNode, v: string, i: number): string {
    const expr = (text: string) => {
      const js = this.expr(text, i, false);
      if (FUNC_CALL(i).test(js)) this.funcHelpers.add(i);
      return js;
    };
    let code: string;
    this.checkLoopVarChange(node, v);
    const name = JSON.stringify(v);
    const item = listItemTarget(v);
    const insert = /^(.*?) 插入第 (.*) 項$/s.exec(v);
    const cell = splitTarget(v);
    const field = splitField(v);
    const scoped = scopedName(v);
    // 輸入 ::a：全域的 a
    if (scoped != null) {
      const g = this.vars.globalVars;
      const conv = (g?.longs ?? []).includes(scoped) ? '__long' : (g?.floats ?? []).includes(scoped) ? '__num' : '__int';
      code = g?.type_var_list.text.includes(scoped)
        ? `__GL[${JSON.stringify(scoped)}] = __inText(input_list, ${i}, ${name});\n`
        : `__GL[${JSON.stringify(scoped)}] = ${conv}(__inNum(input_list, ${i}, ${name}), ${i}, ${name});\n`;
    }
    // 輸入 e.from、輸入 edges[i].w：照欄位的型別讀
    else if (field) {
      const f = fieldOf(parseExpr(v) as Expr & { t: 'field' }, varInfoMap(this.vars));
      const read = f?.type == '文字' ? '__inText' : `${getTarget() == 'cpp' && f && !f.float ? 'Math.trunc' : ''}(__inNum`;
      code = `${expr(field.base)}.${field.field} = ${read}(input_list, ${i}, ${name})${f?.type == '文字' ? '' : ')'};\n`;
    }
    // 輸入 表[a][b]：二維清單的一格
    else if (cell && cell.indexes.length == 2 && this.isVar(cell.name)) {
      const g = JSON.stringify(cell.name);
      const read = this.gridHoldsText(cell.name) ? '__inText' : '__inNum';
      code = `__set2(${cell.name}, ${g}, ${i}, (${expr(cell.indexes[0])}), (${expr(cell.indexes[1])}), ${this.item(cell.name, `${read}(input_list, ${i}, ${g})`, i)});\n`;
    }
    // 輸入 成績 插入第 k 項：跟計算積木的「插入」一樣，k 可以是 1 到 長度+1
    else if (insert) {
      const list = insert[1].trim();
      const listName = JSON.stringify(list);
      code = `__insert(${list}, ${listName}, ${i}, (${expr(insert[2])}), ${this.item(list, `${this.listReader(list)}(input_list, ${i}, ${listName})`, i)});\n`;
    }
    // 輸入 m[k]：map 的一格（照值的型別讀）
    else if (item && this.isMap(item.list)) {
      const holds = this.vars.var_list.value[this.vars.var_list.name.indexOf(item.list)];
      const read = mapParts(holds).value == '文字' ? '__inText' : '__inNum';
      code = this.assign(v, `${read}(input_list, ${i}, ${name})`, i);
    }
    // 輸入 成績[k]：替換第 k 項，跟計算積木一樣從第 1 項開始，超出範圍會提示
    else if (item && this.isVar(item.list)) {
      const list = JSON.stringify(item.list);
      code = `__set(${item.list}, ${list}, ${i}, (${expr(item.index)}), ${this.item(item.list, `${this.listReader(item.list)}(input_list, ${i}, ${list})`, i)});\n`;
    }
    else if (this.isFixed(v)) {
      this.fail(t(`${label(node)}：「${v}」是 array，大小是固定的，不能把值加到最後面。請雙擊積木，選要存到第幾格（索引）。`, `${label(node)}: "${v}" is an array with a fixed size. You cannot add to the end. Double-click the block and choose an index.`), node);
    }
    // set：放進去（不重複）；priority_queue：放到排好的位置
    else if (this.containerKind(v) == 'set') code = `__sins(${v}, ${name}, ${i}, ${this.item(v, `${this.listReader(v)}(input_list, ${i}, ${name})`, i)});\n`;
    else if (this.containerKind(v) == 'pq') code = `__pqpush(${v}, ${name}, ${i}, ${this.item(v, `${this.listReader(v)}(input_list, ${i}, ${name})`, i)}, ${this.vars.type_var_list.pqMin.includes(v)});\n`;
    // stack、queue：輸入的值 push 進去
    else if (this.isList(v) || this.containerKind(v)) code = `${v}.push(${this.item(v, `${this.listReader(v)}(input_list, ${i}, ${name})`, i)});\n`;
    else if ((this.vars.chars ?? []).includes(v)) code = `${v} = __inChar(input_list, ${i}, ${name});\n`;
    else if (this.vars.type_var_list.text.includes(v)) code = `${v} = __inText(input_list, ${i}, ${name});\n`;
    // C++ 的 int：讀到小數時小數去掉
    else code = `${v} = ${this.isIntVar(v) ? `${this.numConv(v)}(` : '('}__inNum(input_list, ${i}, ${name})${this.isIntVar(v) ? `, ${i}, ${name}` : ''});\n`;
    return code;
  }

  /**
   * Python 的輸入：一個積木讀一整行（input()）。
   * 數字變數 n = int(input())；文字變數 s = input()；list a = list(map(int, input().split()))；
   * 二維 list 加一列 g.append(list(map(int, input().split())))；「輸入 a, b」一行讀好幾個 a, b = map(int, input().split())；
   * list 的一格、dict 的一格：a[k] = int(input())
   */
  private pyInput(node: FlowNode, v: string, i: number): string {
    const name = JSON.stringify(v);
    const line = `__line(input_list, ${i}, ${name})`;
    const conv = (target: string, s: string) => {
      const k = this.kindOf(target);
      const nm = JSON.stringify(target);
      if (k == '文字') return s;
      if (k == '數字') return (this.vars.floats ?? []).includes(target) ? `__pyInFloat(${s}, ${i}, ${nm})` : `__pyInInt(${s}, ${i}, ${nm})`;
      return null;
    };
    /** 容器的一格要讀成什麼（照裡面裝的東西） */
    const convElem = (list: string, s: string) => {
      let holds = this.vars.var_list.value[this.vars.var_list.name.indexOf(list)];
      if (this.isMap(list)) holds = mapParts(holds).value;
      const nm = JSON.stringify(list);
      return holds == '文字' ? s : holds == '小數' ? `__pyInFloat(${s}, ${i}, ${nm})` : `__pyInInt(${s}, ${i}, ${nm})`;
    };
    const many = splitArgs(v);
    if (many.length > 1) {
      for (const n of many) {
        this.checkLoopVarChange(node, n);
        if (!conv(n, '')) this.fail(t(`${label(node)}：一次讀好幾個值時，每個都要是數字或文字變數（「${n}」不是）。list 請用一個輸入積木讀一整行。`, `${label(node)}: when reading many values, each one must be a number or text variable ("${n}" is not). Read a list with its own input block.`), node);
      }
      const w = `__w${i}`;
      return `var ${w} = __words(${line}, ${i}, ${name}, ${many.length});\n` + many.map((n, k) => `${n} = ${conv(n, `${w}[${k}]`)};\n`).join('');
    }
    this.checkLoopVarChange(node, v);
    const insert = /^(.*?) 插入第 (.*) 項$/s.exec(v);
    const cell = splitTarget(v);
    if (cell && cell.indexes.length == 2 && this.isVar(cell.name)) {
      return `__set2(${cell.name}, ${JSON.stringify(cell.name)}, ${i}, (${this.expr(cell.indexes[0], i)}), (${this.expr(cell.indexes[1], i)}), ${this.item(cell.name, convElem(cell.name, line), i)});\n`;
    }
    if (insert) {
      const list = insert[1].trim();
      return `__insert(${list}, ${JSON.stringify(list)}, ${i}, (${this.expr(insert[2], i)}), ${this.item(list, convElem(list, line), i)});\n`;
    }
    const item = listItemTarget(v);
    if (item && this.isMap(item.list)) return this.assign(v, convElem(item.list, line), i);
    if (item && this.isList(item.list)) {
      return `__set(${item.list}, ${JSON.stringify(item.list)}, ${i}, (${this.expr(item.index, i)}), ${this.item(item.list, convElem(item.list, line), i)});\n`;
    }
    const kind = this.kindOf(v);
    if (kind == '清單' || kind == '二維清單') {
      const elem = this.pyElem(v);
      if (!elem) this.fail(t(`${label(node)}：裝 tuple 的 list 不能直接輸入，請先輸入到變數，再把 (a, b) 放進去。`, `${label(node)}: a list of tuples cannot be input directly. Input into variables, then add (a, b).`), node);
      const read = `__pyInList(${line}, ${i}, ${name}, ${JSON.stringify(elem)})`;
      return kind == '清單' ? `${v} = ${read};\n` : `${v}.push(${read});\n`;
    }
    if (kind && kind != '數字' && kind != '文字') {
      this.fail(t(`${label(node)}：「${v}」是 ${cppContainerName(this.vars, v)}，不能直接輸入。請先輸入到變數，再放進去。`, `${label(node)}: "${v}" cannot be input directly. Input into a variable first, then put it in.`), node);
    }
    const c = conv(v, line);
    if (!c) this.fail(t(`${label(node)}：「${v}」不是變數表裡的變數。`, `${label(node)}: "${v}" is not in the variable table.`), node);
    return `${v} = ${c};\n`;
  }

  /** Python 的 print：「輸出 a, b」用空白隔開；整個 list、set、dict 是 print(*a) 這樣一項一項印 */
  private pyOutput(what: string, i: number, noNewline = false): string {
    const map = varInfoMap(this.vars);
    const parts = splitArgs(what).map(p => {
      const e = parseExpr(p);
      const k = e.t == 'var' ? this.kindOf(e.name) : null;
      if (e.t == 'var' && k && k != '數字' && k != '文字' && k != '結構') {
        let holds = this.vars.var_list.value[this.vars.var_list.name.indexOf(e.name)];
        if (k == '對應表') holds = mapParts(holds).value;
        // heapq：由小到大（存的時候最後一個是最小的）
        const shown = k == '優先佇列小' ? `${e.name}.slice().reverse()` : e.name;
        return `__pyshow(${shown}, ${holds == '小數'})`;
      }
      return `__pyrepr(${this.expr(p, i)}, ${isFloatExpr(e, map, this.modules)})`;
    });
    // print(..., end=" ")：後面加一個空白，不換行
    return `output_result += ([${parts.join(', ')}].join(' ') + ${noNewline ? '" "' : '"\\n"'});\n`;
  }

  /** Python 的 for 迴圈：for i in range(start, stop, step)、for x in 清單 */
  private pyForLoop(node: FlowNode, py: NonNullable<ReturnType<typeof pyFor>>, i: number, update: string): CodeResult {
    const name = py.name;
    if (this.isVar(name)) {
      this.fail(t(`${label(node)}：迴圈的變數「${name}」跟變數表（或參數、區域變數）的「${name}」同名。for 的變數不用在變數表宣告，請換一個名字，或刪掉變數表裡的「${name}」。`, `${label(node)}: the loop variable "${name}" has the same name as a variable in the table. Rename it, or delete "${name}" from the table.`), node);
    }
    if (this.loopStack.includes(name)) {
      this.fail(t(`${label(node)} 在另一個也用「${name}」的 for 迴圈裡面：裡面的迴圈請換一個名字，例如 j。`, `${label(node)} is inside another for loop that uses "${name}". Use another name for the inner loop, like j.`), node);
    }
    let head: string;
    let as: { type: VarType; init: string; float?: boolean } = { type: '數字', init: '0' };
    if (py.range) {
      const r = py.range;
      const num = (x: string) => `__pyint((${this.expr(x, i)}), ${i}, "range")`;
      head = `var __e${i} = ${num(r.stop)}, __s${i} = ${num(r.step)};\nif (__s${i} == 0) __err('pyRangeStep', ${i}, {});\n`
        + `for (var ${name} = ${num(r.start)}; __s${i} > 0 ? ${name} < __e${i} : ${name} > __e${i}; ${name} += __s${i}) {\n`;
    }
    else {
      const e = parseExpr(py.iter!);
      const map = varInfoMap(this.vars);
      const ty = exprType(e, map, this.modules);
      const owner = e.t == 'var' ? this.kindOf(e.name) : null;
      let holds = e.t == 'var' ? this.vars.var_list.value[this.vars.var_list.name.indexOf(e.name)] : '';
      if (owner == '對應表') holds = mapParts(holds).key;
      // 每一個拿出來的是什麼：字串的字是 str；list 裡裝什麼就是什麼；二維 list 的每一列是 list；dict 是鍵
      as = ty == 'str' ? { type: '文字', init: '' }
        : owner == '二維清單' ? { type: '清單', init: holds }
        : findStruct(holds) ? { type: '結構', init: holds }
        : holds == '文字' ? { type: '文字', init: '' } : { type: '數字', init: '0', float: holds == '小數' };
      head = `var __it${i} = __iter((${this.expr(py.iter!, i)}), ${i}, ${owner == '優先佇列小'});\n`
        + `for (var __k${i} = 0; __k${i} < __it${i}.length; __k${i}++) {\nvar ${name} = __it${i}[__k${i}];\n`;
    }
    this.checkSyntax(node, head + '}');
    return this.withLoopVar(name, () => {
      const l = this.loop(node, '進入迴圈', '離開迴圈');
      const code = head + 'total_step ++;' + update + `if(--__loopTrap < 0) __err('tooManyLoops', ${i}, {});\n` + l.code + '\n}\n'
        + `${name} = undefined;\n` + 'total_step ++;' + update;
      return { code, next: l.next };
    }, as);
  }

  /** C++ 的 for 迴圈：計數變數只在迴圈裡面有（離開後拿掉，第四步就不會再列出來） */
  private forLoop(node: FlowNode, header: { init: string; cond: string; update: string }, i: number, update: string): CodeResult {
    const init = forInit(header.init);
    if (!init) {
      this.fail(t(`${label(node)} 的第一段要寫成「int i = 0」這樣（int、變數名稱、= 起始值）。`, `The first part of ${label(node)} must look like "int i = 0".`), node);
    }
    const name = init.name;
    if (this.isVar(name)) {
      this.fail(t(`${label(node)}：迴圈的計數變數「${name}」跟變數表（或參數、區域變數）的「${name}」同名。for 的計數變數不用在變數表宣告，請換一個名字，或刪掉變數表裡的「${name}」。`, `${label(node)}: the loop counter "${name}" has the same name as a variable in the table (or a parameter). A for counter needs no declaration. Rename it, or delete "${name}" from the table.`), node);
    }
    if (this.loopStack.includes(name)) {
      this.fail(t(`${label(node)} 在另一個也用「${name}」的 for 迴圈裡面：裡面的迴圈請換一個名字，例如 j。`, `${label(node)} is inside another for loop that uses "${name}". Use another name for the inner loop, like j.`), node);
    }
    const nextValue = forUpdate(header.update, name);
    if (nextValue == null) {
      this.fail(t(`${label(node)} 的第三段要改「${name}」，例如 ${name}++、${name}--、${name} = ${name} + 1、${name} += 2。`, `The third part of ${label(node)} must change "${name}", like ${name}++, ${name}--, ${name} = ${name} + 1 or ${name} += 2.`), node);
    }
    const nm = JSON.stringify(name);
    const start = this.expr(init.start, i);
    return this.withLoopVar(name, () => {
      const cond = this.expr(header.cond, i, true);
      const step = this.expr(nextValue, i);
      const head = `for (var ${name} = __int((${start}), ${i}, ${nm}); ${cond}; ${name} = __int((${step}), ${i}, ${nm})) {\n`;
      this.checkSyntax(node, head + '}');
      const l = this.loop(node, '進入迴圈', '離開迴圈');
      const code = head + 'total_step ++;' + update + `if(--__loopTrap < 0) __err('tooManyLoops', ${i}, {});\n` + l.code + '\n}\n'
        // 離開迴圈：計數變數就沒有了（跟 C++ 一樣）
        + `${name} = undefined;\n` + 'total_step ++;' + update;
      return { code, next: l.next };
    });
  }

  /** 迴圈：先走「進入迴圈/假」那條直到繞回自己，出口是「離開迴圈/真」那條 */
  private loop(node: FlowNode, enter: string, exit: string): CodeResult {
    this.loopDepth++;
    try {
      return this.loopBody(node, enter, exit);
    }
    finally {
      this.loopDepth--;
    }
  }

  private loopBody(node: FlowNode, enter: string, exit: string): CodeResult {
    const isEnter = (t: string) => isEnterLink(node, t);
    const isExit = (t: string) => isExitLink(node, t);
    let next = this.nextOf(node, isEnter);
    if (!next) this.fail(t(`迴圈${label(node)} 少了「${enter}」的箭頭（迴圈裡要做的事）。`, `The loop ${label(node)} needs a "${arrowName(enter)}" arrow (what to repeat).`), node);
    let code = '';
    while (next != node) {
      guard(this.counter);
      const r = this.toCode(next);
      code += r.code;
      // break / continue：這條路到這裡結束
      if (!r.next && r.jumps) break;
      if (!r.next) {
        if (next.text == '結束') {
          // 條件迴圈走「進去做」那條卻走到結束：多半是真假接反了（例如想要 while，卻選了「達成條件就離開」）
          if (node.figure == 'While_Loop' && !eofVar(node.text)) {
            this.fail(isWhileMode(node)
              ? t(`迴圈${label(node)} 是「條件成立才執行」：真＝執行迴圈裡的積木，假＝離開迴圈。現在真那條走到「結束」了，真假是不是接反了？`, `The loop ${label(node)} runs while the condition is true: Yes = do the blocks inside, No = leave. The Yes path reaches "End". Are Yes and No swapped?`)
              : t(`迴圈${label(node)} 是「達成條件就離開」：假＝再做一次，真＝離開迴圈。現在假那條走到「結束」了，真假是不是接反了？如果你要的是條件成立才執行，點兩下迴圈改選「條件成立才執行」。`, `The loop ${label(node)} stops when the condition is true: No = do it again, Yes = leave. The No path reaches "End". Are Yes and No swapped? To run while the condition is true, double-click the loop and choose "Run while true".`), next);
          }
          this.fail(t(`迴圈${label(node)} 裡面的積木要接回迴圈，不能直接接到「結束」。`, `Blocks inside the loop ${label(node)} must go back to the loop, not to "End".`), next);
        }
        this.fail(label(next) + t(' 後面沒有接箭頭：迴圈裡最後一個積木要用箭頭接回迴圈。', ' has no arrow. The last block in a loop needs an arrow back to the loop.'), next);
      }
      next = r.next;
    }
    const after = this.nextOf(node, isExit);
    if (!after) this.fail(t(`迴圈${label(node)} 少了「${exit}」的箭頭（迴圈結束後要做的事）。`, `The loop ${label(node)} needs a "${arrowName(exit)}" arrow (what to do after the loop).`), node);
    return { code, next: after };
  }

  /** 判斷的一個分支：一路走到匯合點（有兩條以上箭頭指進來的積木）為止 */
  private branch(node: FlowNode, pred: (text: string) => boolean, name: string): CodeResult {
    let next = this.nextOf(node, pred);
    if (!next) this.fail(t(`判斷${label(node)} 少了「${name}」的箭頭。`, `The decision ${label(node)} needs a "${arrowName(name)}" arrow.`), node);
    let code = '';
    let num = this.linksInto(next, node);
    while (next && ((next.figure != 'Diamond' && num == 1) || (next.figure == 'Diamond' && num < 2))) {
      guard(this.counter);
      const r = this.toCode(next);
      code += r.code;
      if (r.jumps) return { code, next: undefined, jumps: true };
      if (!r.next && next.text != '結束') this.noNext(next);
      next = r.next;
      num = this.linksInto(next, node);
    }
    return { code, next, jumps: false };
  }

  /** 從「開始」走到「結束」 */
  program(): string {
    let start = this.nodes.find(n => n && n.text == '開始');
    if (!start) this.fail(t('流程圖少了「開始」。', 'The flowchart needs a "Start" block.'), null);
    let code = '';
    while (start.text != '結束') {
      guard(this.counter);
      const r = this.toCode(start);
      code += r.code;
      if (!r.next) this.noNext(start);
      start = r.next;
    }
    code += this.toCode(start).code;
    // 每個用到這些函式的積木各一個版本，錯誤時才知道是哪個積木
    const helpers = [...this.funcHelpers].map(i =>
      `function __len_${i}(v) { return __len(v, ${i}); }\n`
      + `function __find_${i}(l, v) { return __find(l, v, ${i}); }\n`
      + `function __has_${i}(l, v) { return __has(l, v, ${i}); }\n`
      + `function __stoi_${i}(v) { return __stoi(v, ${i}); }\n`
      + `function __tostr_${i}(v, fl) { return __tostr(v, fl); }\n`
      + `function __float_${i}(v) { return __float(v, ${i}); }\n`
      + `function __abs_${i}(v) { return __abs(v, ${i}); }\n`
      + `function __sum_${i}(v) { return __sum(v, ${i}); }\n`
      + `function __ordp_${i}(v) { return __ordp(v, ${i}); }\n`
      + `function __chrp_${i}(v) { return __chrp(v, ${i}); }\n`
      + `function __round_${i}(v, nd) { return __round(v, ${i}, nd); }\n`
      + `function __max_${i}() { return __maxmin(arguments, ${i}, true); }\n`
      + `function __min_${i}() { return __maxmin(arguments, ${i}, false); }\n`).join('')
      // 算式裡執行有回傳值的模組
      + [...this.callHelpers].map(key => {
        const [k, i] = key.split(':');
        return `function __mod${k}_at${i}() { __stack.push(${i}); var r = __mod${k}.apply(null, arguments); __stack.pop(); return r; }\n`;
      }).join('');
    return helpers + code;
  }

  /** 算式裡執行模組的積木：「模組編號:積木編號」 */
  private callHelpers = new Set<string>();
}

export interface RunResult {
  totalStep: number;
  /** 每一步正在執行的積木 index */
  step: number[];
  /** 每一步所有變數的值（清單是陣列） */
  var: Record<string, unknown>[];
  /** 每一步為止的輸出 */
  output: string[];
  /** 每一步在模組裡的話：是從哪些積木一層一層執行進來的（最後一個是最近的那一層）；在主流程是空的 */
  stack: number[][];
  /** 執行到一半出錯：前面的步驟照樣保留，最後一步之後就是這個錯誤 */
  error?: FlowError;
  /** 步驟太多：中間略過幾步沒有記下來（只記前 MAX_STEPS 步和最後一步） */
  skipped?: number;
}

/** 所有迴圈加起來最多跑幾次（超過就當成停不下來） */
const MAX_LOOPS = 1_000_000;
/** 第四步最多記幾步（太多瀏覽器會卡住）；之後的只記最後一步 */
export const MAX_STEPS = 3000;

/** 變數的初始值：清單一開始是空的；文字變數沒加引號時自動加上；數字變數要是數字 */
function initialValue(vars: VarStore, name: string, raw: string | undefined): string {
  // 指標：一開始是 nullptr（沒有指到任何東西）
  if (vars.type_var_list.ptr.includes(name) || vars.type_var_list.ptr2.includes(name)) {
    if (!findStruct(raw) && raw != INT_PTR) throw new FlowError(t(`指標「${name}」指到的 struct「${raw ?? ''}」不存在：請到第三步重新選型別。`, `The struct "${raw ?? ''}" that the pointer "${name}" points to does not exist. Choose the type again in step 3.`));
    return 'null';
  }
  // struct 變數：每個欄位是 0（string 是空的），跟 Edge e = {}; 一樣
  if (vars.type_var_list.record.includes(name)) {
    const s = findStruct(raw);
    if (!s) throw new FlowError(t(`變數「${name}」的 struct「${raw ?? ''}」不存在：請到第三步重新選型別。`, `The struct "${raw ?? ''}" of "${name}" does not exist. Choose the type again in step 3.`));
    // 每個欄位的初始值：數字要是數字（int 不能有小數），文字沒加引號時自動加上
    const init = vars.structInits?.[name] ?? {};
    const parts = s.fields.flatMap(f => {
      const v = (init[f.name] ?? '').trim();
      if (!v) return [];
      if (f.type == '文字') return [`${JSON.stringify(f.name)}: ${/^(".*"|'.*')$/.test(v) ? JSON.stringify(v.slice(1, -1)) : JSON.stringify(v)}`];
      if (!isNumeric(v)) throw new FlowError(t(`變數「${name}」的欄位 ${f.name} 是數字，但初始值「${v}」不是數字：請到第三步的變數表修改。`, `The field ${f.name} of "${name}" is a number, but its start value "${v}" is not. Change it in the variable table (step 3).`));
      if (isCode() && !f.float && !Number.isInteger(Number(v))) {
        throw new FlowError(t(`變數「${name}」的欄位 ${f.name} 是 int（整數），但初始值「${v}」有小數：請到第三步的變數表改成整數。`, `The field ${f.name} of "${name}" is an int, but its start value "${v}" has a decimal part. Change it in step 3.`));
      }
      return [`${JSON.stringify(f.name)}: ${Number(v)}`];
    });
    return parts.length ? `Object.assign(__new(${JSON.stringify(raw)}), {${parts.join(', ')}})` : `__new(${JSON.stringify(raw)})`;
  }
  // C++ 的 array：一開始就有固定的格數，每格是 0（裝 string 的是空的文字），跟 int a[5] = {}; 一樣
  if (vars.type_var_list.fixed.includes(name) && vars.flowSized?.includes(name)) return 'null';
  if (vars.type_var_list.fixed.includes(name)) {
    const size = (vars.sizes?.[name] ?? '').trim();
    if (!/^\d+$/.test(size) || Number(size) < 1 || Number(size) > 1000) {
      throw new FlowError(t(`array「${name}」的大小要是 1 到 1000 的整數，現在是「${size}」：請到第三步的變數表修改。`, `The size of the array "${name}" must be a whole number from 1 to 1000. Now it is "${size}". Change it in the variable table (step 3).`));
    }
    if (findStruct(raw)) return `Array.from({ length: ${Number(size)} }, function () { return __new(${JSON.stringify(raw)}); })`;
    return `Array(${Number(size)}).fill(${raw == '文字' ? '""' : '0'})`;
  }
  if (vars.type_var_list.map.includes(name)) return '{__map: []}';
  if (vars.type_var_list.set.includes(name)) return '{__set: []}';
  if (vars.type_var_list.array.includes(name) || vars.type_var_list.grid.includes(name) || vars.type_var_list.stack.includes(name) || vars.type_var_list.queue.includes(name) || vars.type_var_list.pq.includes(name)) return '[]';
  const value = (raw ?? '').trim();
  // char：一個字（沒填是空白）
  if ((vars.chars ?? []).includes(name)) {
    const c = charInit(raw);
    if (c == null) throw new FlowError(t(`變數「${name}」是 char（一個字），但初始值「${value}」不只一個字：請到第三步的變數表改成一個字，例如 a。`, `"${name}" is a char (one letter), but its start value "${value}" has more than one letter. Change it to one letter, like a (step 3).`));
    return JSON.stringify(c);
  }
  if (vars.type_var_list.text.includes(name)) {
    return /^(".*"|'.*')$/.test(value) ? value : JSON.stringify(value);
  }
  if (value == '') return '0';
  if (!isNumeric(value)) throw new FlowError(t(`變數「${name}」是數字，但初始值「${value}」不是數字：請到第三步的變數表修改。`, `"${name}" is a number variable, but its start value "${value}" is not a number. Change it in the variable table (step 3).`));
  if (isCode() && !(vars.floats ?? []).includes(name) && !Number.isInteger(Number(value))) {
    throw new FlowError(t(`變數「${name}」是 int（整數），但初始值「${value}」有小數：請到第三步的變數表改成整數，或把型別改成 float（小數）。`, `"${name}" is an int, but its start value "${value}" has a decimal part. Change it to a whole number, or make the type float (step 3).`));
  }
  return value;
}

/** 用某一組測資執行流程圖，記錄每一步；沒辦法執行時丟出 FlowError（附上給學生看的說明） */
export function buildRun(diagram: Diagram, vars: VarStore, inputText: string, modules: ModuleSource[] = []): RunResult {
  // 測資的輸入用空白、換行或逗號分開，每一項先當文字，存進變數時再依型別轉換
  // Python：一次讀一整行，所以照行分開（最後的空行不算）
  const input_list = isPython()
    ? inputText.replace(/\r/g, '').replace(/\n+$/, '').split('\n')
    : inputText.split(/[\n\s,]+/g).filter(s => s != '');

  // 變數表裡沒填名稱的列不算
  const names = vars.var_list.name.filter(n => n.trim() != '');
  // C++：全域變數一份、main 的一份（可以同名：不同的作用域）
  const cpp = getTarget() == 'cpp';
  const gv = cpp ? vars.globalVars ?? createVarStore() : null;
  const globalNames = gv ? gv.var_list.name.filter(n => n.trim() != '') : [];
  const shadowed = new Set(vars.shadowed ?? []);
  /** main 自己的變數（C++ 宣告在 main 裡面）；不是 C++ 時全部都放在最外層 */
  const mainNames = cpp ? names.filter(n => !globalNames.includes(n) || shadowed.has(n)) : names;
  // 同一個作用域裡有兩個變數同名（舊作品，或匯入的作品）：流程圖上分不出是哪一個
  const twice = [names, globalNames].map(list => list.find((n, k) => list.indexOf(n) != k)).find(Boolean);
  if (twice) throw new FlowError(t(`變數表裡有兩個變數都叫「${twice}」：流程圖上分不出是哪一個，請到第三步把其中一個改名。`, `Two variables are both called "${twice}". You cannot tell them apart in the flowchart. Rename one of them in step 3.`));
  // C++：名稱只能用英文（舊作品、從別的語言換過來的還留著中文名稱時，在這裡說明）
  const cppNames: [string, string][] = [
    ...[...names, ...globalNames.filter(n => !names.includes(n))].map(n => [t('變數', 'Variable'), n] as [string, string]),
    ...modules.flatMap(m => [
      [t('模組', 'Module'), m.info.name] as [string, string],
      ...m.info.params.map(p => [t(`模組「${m.info.name}」的參數`, `Parameter of "${m.info.name}"`), p.name] as [string, string]),
      ...(m.info.locals ?? []).filter(v => v.name.trim()).map(v => [t(`模組「${m.info.name}」的區域變數`, `Local variable of "${m.info.name}"`), v.name.trim()] as [string, string]),
    ]),
  ];
  for (const [what, n] of cppNames) {
    const why = cppNameProblem(n);
    if (why) throw new FlowError(`${what}：${why}${t('請到第三步改名字（流程圖裡用到的地方會跟著改）。', ' Rename it in step 3 (the flowchart changes with it).')}`);
  }
  // 變數跟模組或參數同名：流程圖上分不出是哪一個，請學生改名（建立模組時會擋，但之後才新增的變數要在這裡擋）
  for (const m of modules) {
    if (names.includes(m.info.name)) {
      throw new FlowError(t(`變數表裡的「${m.info.name}」跟模組同名：請把變數或模組改一個名字。`, `The variable "${m.info.name}" has the same name as a module. Rename one of them.`));
    }
    // 參數、區域變數可以跟全域變數同名（模組裡指的是自己的）；但不能跟模組同名，彼此也不能重複
    const own = [...m.info.params.map(p => p.name), ...(m.info.locals ?? []).map(v => v.name.trim()).filter(Boolean)];
    const clash = own.find((n, k) => modules.some(x => x.info.name == n) || own.indexOf(n) != k);
    if (clash) {
      throw new FlowError(t(`模組「${m.info.name}」的「${clash}」跟模組名稱、參數或另一個區域變數同名，流程圖上分不出是哪一個：請改一個名字。`, `"${clash}" in "${m.info.name}" has the same name as a module, parameter or another local variable. Rename it.`));
    }
    const locals = (m.info.locals ?? []).map(v => v.name.trim()).filter(Boolean);
    for (const n of locals) {
      if (!syntaxOk(`var ${n};`)) throw new FlowError(t(`模組「${m.info.name}」的區域變數名稱「${n}」不能用：名稱裡不能有空白或符號，也不能用數字開頭。`, `"${n}" cannot be a variable name. Do not use spaces or symbols, and do not start with a number.`));
    }
    // C++：主流程的變數寫在 main 裡面，模組用不到（要用值就用參數傳進來，要帶回去就用回傳）；全域變數可以
    if (getTarget() == 'cpp') {
      const own = new Set([...m.info.params.map(p => p.name), ...locals, ...(vars.globals ?? [])]);
      const sheet = modules.indexOf(m) + 1;
      m.diagram.nodes.forEach((node, k) => {
        const tokens = node ? tokenize(node.text) : [];
        const used = tokens.find((tk, j) => tk.type == 'name' && names.includes(tk.text) && !own.has(tk.text) && tokens[j - 1]?.text != '.');
        if (used) {
          throw new FlowError(t(
            `模組「${m.info.name}」裡用了主流程的變數「${used.text}」：C++ 的主流程變數寫在 main 裡面，模組用不到。要用它的值，請加一個參數傳進來；要把結果帶回主流程，請用回傳。或是到第三步把「${used.text}」勾成「全域」，每個模組就都用得到。`,
            `The module "${m.info.name}" uses "${used.text}" from the main flow. In C++ those variables are inside main, so a module cannot use them. Pass the value in as a parameter, and use a return value to bring a result back. Or mark "${used.text}" as Global in step 3 so every module can use it.`,
          ), sheetId(sheet, k));
        }
      });
    }
  }
  // 測資的輸入放在外面，主程式和模組都讀同一份；__depth 是模組執行自己的層數
  let code = `var total_step = 0;\nvar output_result = "";\nvar step_list = {step: [], var: [], output: [], stack: []};\nvar __loopTrap = ${MAX_LOOPS};\nvar __depth = 0;\nvar __stack = [];\nvar __frames = [];\n`;
  code += 'var input_list = ' + JSON.stringify(input_list) + ';\n';
  // Python：測資完全空白時 input_list 是 ['']（一行空的），但真的 sys.stdin 什麼都沒有：「一直輸入到沒有資料」一圈都不跑
  code += 'var __NO_INPUT = ' + (isPython() && input_list.length == 1 && input_list[0] == '') + ';\n';
  const fixedNames = [...vars.type_var_list.fixed, ...(gv?.type_var_list.fixed ?? []), ...modules.flatMap(m => (m.info.locals ?? []).filter(v => v.type == '陣列').map(v => v.name.trim()))];
  code += 'var __FIXED = ' + JSON.stringify(Object.fromEntries(fixedNames.map(n => [n, true]))) + ';\n';
  // 大小在流程圖中建立的 array
  const flowNames = [...(vars.flowSized ?? []), ...(gv?.flowSized ?? []), ...modules.flatMap(m => (m.info.locals ?? []).filter(v => v.type == '陣列' && v.sizeLater).map(v => v.name.trim()))];
  code += 'var __FLOW = ' + JSON.stringify(Object.fromEntries(flowNames.map(n => [n, true]))) + ';\n';
  // 全域變數在 main 外面宣告，大小要固定
  const globalFlow = gv?.flowSized?.[0];
  if (globalFlow) throw new FlowError(t(`全域的 array「${globalFlow}」大小要在變數表固定：C++ 的全域 array 不能用變數決定大小。`, `The global array "${globalFlow}" needs a fixed size in the variable table. A global C++ array cannot use a variable for its size.`));
  for (const s of getStructs()) {
    if (!s.fields.length) throw new FlowError(t(`struct ${s.name} 還沒有欄位：請到第三步替它加上欄位，或把它刪掉。`, `The struct ${s.name} has no fields yet. Add fields in step 3, or delete it.`));
  }
  code += 'var __STRUCTS = ' + JSON.stringify(Object.fromEntries(allStructs().map(s => [s.name, Object.fromEntries(s.fields.map(f => [f.name, fieldInit(f)]))]))) + ';\n';
  // 每種 struct（和 pair）每個欄位的 C++ 型別：{a, b} 變成一筆時照這個轉
  code += 'var __FTYPES = ' + JSON.stringify(Object.fromEntries(allStructs().map(s => [s.name, Object.fromEntries(s.fields.map(f => [f.name, fieldCppType(f)]))]))) + ';\n';
  code += runtime();
  const declare = (store: VarStore, name: string) => {
    const decl = 'var ' + name + ' = ' + initialValue(store, name, store.var_list.value[store.var_list.name.indexOf(name)]) + ';\n';
    if (!syntaxOk(decl)) throw new FlowError(t(`變數名稱「${name}」不能用：名稱裡不能有空白或符號，也不能用數字開頭。`, `"${name}" cannot be a variable name. Do not use spaces or symbols, and do not start with a number.`));
    return decl;
  };
  /** 寫在最外層的變數（模組看得到）：C++ 是全域變數；其他語言是全部的變數 */
  const topNames = cpp ? globalNames : names;
  for (const name of topNames) code += declare(gv ?? vars, name);
  // C++ 的 main 自己的變數：宣告在 flowchart_code 裡面（模組看不到；跟全域變數同名時蓋住全域的）
  const mainPrelude = cpp
    ? mainNames.map(n => declare(vars, n)).join('') + 'var __mainNow = function(){ var o = {' + mainNames.map(n => JSON.stringify(n) + ': ' + n).join(',') + '}; '
      + forLoopVars(diagram.nodes).map(n => `if (typeof ${n} != 'undefined') o[${JSON.stringify(n)}] = ${n};`).join(' ') + ' return o; };\n__mainSnap = __mainNow;\n'
    : '';
  // 「主流程的a」：模組裡讀寫主流程的 a（Scratch；見 withParams）
  if (!cpp) {
    code += 'var __G = {' + names.map(n => {
      const key = JSON.stringify(GLOBAL_PREFIX + n);
      return `get ${key}() { return ${n}; }, set ${key}(v) { ${n} = v; }`;
    }).join(', ') + '};\n';
  }
  // 第四步要看的變數：最外層的（被 main 同名變數蓋住的全域變數叫「x（全域）」）＋ main 自己的
  if (cpp) code += 'var __GL = {' + globalNames.map(n => `get ${JSON.stringify(n)}() { return ${n}; }, set ${JSON.stringify(n)}(v) { ${n} = v; }`).join(', ') + '};\n';
  code += 'var __mainSnap = null;\n';
  code += 'function __globals(){ var o = {' + topNames.map(n => JSON.stringify(shadowed.has(n) ? shadowLabel(n) : n) + ': ' + n).join(',') + '}; if (__mainSnap) { var m = __mainSnap(); for (var k in m) o[k] = m[k]; } return o; }\n';
  // 每一步都記下來給第四步看；步驟太多時（大的測資、排序）只記前 MAX_STEPS 步，之後只記住最後一步，執行完再補上，瀏覽器才不會卡住
  code += 'function __record(a,b){\nstep_list.output.push(output_result);\nstep_list.step.push(a);\nif (b && typeof b == "object" && __frames.length) b.__frames = __frames.slice(-20).map(function (f, k, all) { return { sheet: f.sheet, depth: __frames.length - all.length + k + 1, vals: f.get() }; });\nif (__H.length > 1 && b && typeof b == "object") b.__heap = __H.slice(1);\nstep_list.var.push(typeof b=="object" ? JSON.parse(JSON.stringify(b)) : b);\nstep_list.stack.push(__stack.slice());\n}\n';
  code += `var __skipped = 0;\nvar __last = null;\nfunction Update_output(a,b){\nif (step_list.step.length < ${MAX_STEPS}) { __record(a, b); return; }\n__skipped++;\n__last = [a, b];\n}\n`;
  const infos = modules.map(m => m.info);
  const mainGen = new CodeGenerator(diagram, vars, 0, infos);
  mainGen.mainPrelude = mainPrelude;
  code += mainGen.program();
  // 模組：每個模組一個函式（__mod1、__mod2…）
  modules.forEach((m, k) => {
    code += new CodeGenerator(m.diagram, vars, k + 1, infos, m.info.params, m.info.locals).program();
  });
  // 執行到一半出錯時，保留出錯前的每一步，學生才看得到變數是怎麼變的
  code += 'var __error = null;\ntry { flowchart_code(); } catch (e) { __error = e; }\n';
  // 略過的步驟裡最後一步（執行結束或出錯的那一步）補上
  code += 'if (__last) { __skipped--; __record(__last[0], __last[1]); }\n';
  code += 'return {totalStep: total_step, step: step_list.step, var: step_list.var, output: step_list.output, stack: step_list.stack, skipped: __skipped, error: __error};\n';

  console.log('code = \n', code);
  const diagrams = [diagram, ...modules.map(m => m.diagram)];
  let result: Omit<RunResult, 'error'> & { error: unknown };
  try {
    result = Function('__FlowError', code)(FlowError);
  }
  catch (e) {
    throw explainError(e, diagrams);
  }
  // 有略過步驟時，第四步的最後一步就是記下來的最後一筆
  if (result.skipped) result.totalStep = result.step.length - 1;
  if (result.error == null) return { ...result, error: undefined };
  // 連第一步都沒跑到就出錯：當成整個沒辦法執行
  if (result.step.length == 0) throw explainError(result.error, diagrams);
  return { ...result, totalStep: result.step.length - 1, error: explainError(result.error, diagrams) };
}

/** 執行時的錯誤換成給學生看的說明；diagrams 是主程式和各個模組的流程圖 */
function explainError(e: unknown, diagrams: Diagram[]): FlowError {
  if (e instanceof FlowError) return e;
  // 模組執行自己太多層，JavaScript 自己的堆疊先滿了
  if (e instanceof RangeError) return new FlowError(runtimeMessages().tooDeep);
  const missing = e instanceof ReferenceError && /^(.+) is not defined$/.exec(e.message);
  if (missing) {
    const name = missing[1];
    let at: number | null = null;
    diagrams.forEach((d, sheet) => {
      const k = d.nodes.findIndex(n => n != null && n.text.includes(name));
      if (at == null && k >= 0) at = sheetId(sheet, k);
    });
    return new FlowError(t(`「${name}」沒有定義：請到第三步的變數表新增這個變數，或檢查積木裡是不是打錯字。`, `"${name}" is not a variable. Add it to the variable table (step 3), or check the spelling in your blocks.`), at);
  }
  if (e instanceof SyntaxError) {
    return new FlowError(t('有積木的寫法程式看不懂：請檢查變數名稱、運算式的括號和引號。', 'A block cannot be read. Check the variable names, ( ) and " ".'));
  }
  return new FlowError(t('執行時發生錯誤：', 'Something went wrong: ') + (e as Error).message);
}
