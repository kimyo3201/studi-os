import { useState, useEffect, useRef, useCallback } from "react";

// ── 상수 ──────────────────────────────────────────────────────────────────────
const ACTIVITIES = ["노트 필기","문제 풀이","백지 인출","개념 회독"];
const STUDY_WINDOW_START = 7*60;
const STUDY_WINDOW_END = 26*60+30;
const SUBJECTS = [...new Set(["수학","영어","국어","과학","사회","한국사","물리","화학","생물","지구과학","모의고사 국어 - 비문학","모의고사 국어 - 문학","모의고사 국어 - 전체","모의고사 수학","기타"])];

// 계획 실패 사유 코드 — 하루의 실패 원인을 한 번만 태깅해 여러 계획에 적용할 수 있음
const FAIL_REASONS = {
  TIME:       { label:"시간 부족/계획 과다", desc:"할 수 있는 시간보다 계획량이 많았음", color:"#f59e0b" },
  FATIGUE:    { label:"체력/집중력 소진", desc:"피로·졸림·집중 붕괴로 수행하지 못함", color:"#ef4444" },
  INTERRUPT:  { label:"돌발 일정/환경", desc:"예상하지 못한 일정·이동·환경 변수", color:"#06b6d4" },
  DIFFICULTY: { label:"예상보다 어려움", desc:"난이도나 소요 시간을 과소평가함", color:"#a855f7" },
  AVOID:      { label:"회피/딴짓", desc:"해야 했지만 미루거나 다른 행동으로 빠짐", color:"#dc2626" },
  PRIORITY:   { label:"우선순위 변경", desc:"더 중요한 공부를 먼저 하느라 밀림", color:"#3b82f6" },
  SKIP:       { label:"그냥 안 함", desc:"뚜렷한 외부 이유 없이 실행하지 않음", color:"#806D5C" },
};

// 계획을 "삭제"할 때도 이유를 남긴다. 화면에서는 사라지지만 plans2 안에는
// 원본 계획은 실제 삭제(tombstone)하고 별도 삭제 로그를 남겨 리포트에서 원인을 분석한다.
const DELETE_REASONS = {
  TIME:         { label:"시간 부족", desc:"시간이 없어 이번 계획을 아예 제거", color:"#f59e0b" },
  LOW_PRIORITY: { label:"중요도 낮음", desc:"지금 할 가치가 낮아 계획에서 제거", color:"#64748b" },
  REPLACED:     { label:"다른 계획으로 대체", desc:"더 적절한 공부/계획으로 교체", color:"#3b82f6" },
  NOT_NEEDED:   { label:"더 이상 필요 없음", desc:"이미 해결됐거나 할 필요가 없어짐", color:"#22c55e" },
  DUPLICATE:    { label:"중복/잘못 추가", desc:"중복 등록 또는 입력 실수", color:"#a855f7" },
  OTHER:        { label:"기타", desc:"위 항목에 해당하지 않음", color:"#806D5C" },
};

const MEMO_SUBJECT = "기타";
const STUDY_SUBJECTS = SUBJECTS.filter(s=>s!==MEMO_SUBJECT);
const isOtherMemo = p=>p?.memoOnly===true;
const isOtherPlan = p=>p?.subject===MEMO_SUBJECT;
const FILLER_SLOT = "미집계"; // 불가피한 시간·타이머로 따로 측정하지 않은 시간: 공부량에서 제외
const FILLER_COLOR = { bg:"#D4D1CC", light:"#D4D1CC65", text:"#514E49" };
const SUBJECT_COLORS = {
  "모의고사 국어 - 비문학": {bg:"#C5D4B5",light:"#C5D4B565",text:"#405435"},
  "모의고사 국어 - 문학": {bg:"#C5D4B5",light:"#C5D4B565",text:"#405435"},
  "모의고사 국어 - 전체": {bg:"#C5D4B5",light:"#C5D4B565",text:"#405435"},
  "모의고사 수학": {bg:"#E5C3A4",light:"#E5C3A465",text:"#694522"},
  "전과목 공통": {bg:"#D9D2C6",light:"#D9D2C665",text:"#655744"},
  "수학": {bg:"#E5C3A4",light:"#E5C3A465",text:"#694522"},
  "영어": {bg:"#E9D9A6",light:"#E9D9A665",text:"#685222"},
  "국어": {bg:"#C5D4B5",light:"#C5D4B565",text:"#405435"},
  "과학": {bg:"#BFD4E1",light:"#BFD4E165",text:"#35586D"},
  "사회": {bg:"#D7CBB9",light:"#D7CBB965",text:"#655744"},
  "한국사": {bg:"#D7D2AE",light:"#D7D2AE65",text:"#5C592B"},
  "물리": {bg:"#BBD8D4",light:"#BBD8D465",text:"#365C59"},
  "화학": {bg:"#D1C8DF",light:"#D1C8DF65",text:"#54446D"},
  "생물": {bg:"#B9D5C7",light:"#B9D5C765",text:"#365E4A"},
  "지구과학": {bg:"#E5C6CE",light:"#E5C6CE65",text:"#784654"},
  "기타": {bg:"#D8CDBF",light:"#D8CDBF65",text:"#685746"},
};
const ERROR_CODES = {
  "XC-N": { desc:"신개념", detail:"처음 접한 새로운 개념을 몰라서 틀림", color:"#f97316" },
  "XC":   { desc:"기본 개념 공부 부족", detail:"배운 기본 개념이지만 공부가 부족해서 틀림", color:"#ef4444" },
  "XC-J": { desc:"새로운 풀이·활용", detail:"아는 개념이지만 새로운 풀이 또는 활용에서 틀림", color:"#10b981" },
  "XM-F/T": { desc:"발문 체크 누락", detail:"문제의 발문을 확인하지 않음", color:"#06b6d4" },
  "XM-R": { desc:"문제 1회독 누락", detail:"문제를 한 번 끝까지 읽지 않고 풂", color:"#a78bfa" },
  "XM-C": { desc:"마지막 확인·검토 누락", detail:"마지막에 체크한 답이나 풀이를 확인·검토하지 않음", color:"#3b82f6" },
};
// 이전 기록의 코드는 임의로 변환하지 않는다. 과거 코드를 읽고 표시할 수 있도록 유지한다.
const LEGACY_ERROR_CODES = {
  "XM-F": { desc:"기존 정독 누락", detail:"이전 체계에서 기록됨", color:"#a78bfa" },
  "XM-T/F": { desc:"기존 참/거짓 체크", detail:"이전 체계에서 기록됨", color:"#06b6d4" },
  "XM-V": { desc:"기존 검토 누락", detail:"이전 체계에서 기록됨", color:"#3b82f6" },
  "XJ": { desc:"기존 적용 오류", detail:"이전 체계에서 기록됨", color:"#10b981" },
};
const ALL_ERROR_CODES = {...LEGACY_ERROR_CODES, ...ERROR_CODES};
const ERROR_MAJOR = {
  "XC-N":"XC", "XC":"XC", "XC-J":"XC",
  "XM-F/T":"XM", "XM-R":"XM", "XM-C":"XM",
};
const ERROR_MAJOR_LABEL = {
  XC: { label:"XC — 개념·활용", desc:"신개념 / 기본 개념 공부 부족 / 새로운 풀이·활용", color:"#ef4444" },
  XM: { label:"XM — 독해·검토", desc:"발문 체크 / 1회독 / 최종 검토", color:"#3b82f6" },
};
const STORAGE_KEY = "studyos_v6";
const LEGACY_STORAGE_KEY = "studyos_v5";
const SLOT_H = 22; // px per 10min slot
const SLOTS_PER_HOUR = 6;
const START_HOUR = 6;
const TOTAL_HOURS = 24;
const TOTAL_SLOTS = TOTAL_HOURS * SLOTS_PER_HOUR; // 144

const initialData = {
  timetable: {},      // { date: { slot: legacySubject | {kind,planId,subject,content} } }
  plans: {},          // { "2024-01-01": "오늘 계획 텍스트" }
  wrongs: [],
  folderNames: {},
  weekGoals: {},       // { "2024-W03": "이번 주 목표 텍스트" } -- 구버전, 마이그레이션용
  monthGoals: {},      // { "2024-01": "이번 달 목표 텍스트" } -- 구버전, 마이그레이션용
  goalItems: [],        // 상세 목표 항목들: { id, scope:"week"|"month", scopeKey, subject, content, difficulty, status, note }
  nightNotes: {},       // 밤 마무리 한줄: { "2024-01-01": "오늘 한줄 메모" }
  schoolDays: {}, // 날짜별 학교/6교시/7교시/휴일
  timeLabels: {}, // 날짜별 타임테이블 슬롯: 휴식/이탈/개인일정
  analogRecords: [],     // 손글씨 시/공부 일기 사진: { id, date, kind:"poem"|"diary", photo, createdAt }
};

// ISO 주차 키 계산 (월요일 시작 기준)
function getWeekKey(dateStr) {
  const d = new Date(dateStr);
  const day = d.getDay();
  const monday = new Date(d);
  monday.setDate(d.getDate() - (day===0?6:day-1));
  const year = monday.getFullYear();
  const jan1 = new Date(year,0,1);
  const week = Math.ceil((((monday-jan1)/86400000) + jan1.getDay()+1)/7);
  return `${year}-W${String(week).padStart(2,"0")}`;
}
function getMonthKey(dateStr) {
  return dateStr.slice(0,7); // "2024-01"
}

function loadCurrentFallback() {
  try {
    const r = localStorage.getItem(STORAGE_KEY);
    return r ? JSON.parse(r) : null;
  } catch { return null; }
}
function loadLegacyFallback() {
  try {
    const r = localStorage.getItem(LEGACY_STORAGE_KEY);
    return r ? JSON.parse(r) : null;
  } catch { return null; }
}
function loadFallback() {
  return loadCurrentFallback() || loadLegacyFallback() || initialData;
}

// ── 동기화 v3: 오프라인 우선 + 항목/슬롯 단위 병합 + 삭제 tombstone + CAS ────────
// 설계 목표
// 1) 화면 데이터 구조는 그대로 유지한다. 기존 UI/리포트/계획/오답 기능을 건드리지 않는다.
// 2) 로컬 원본은 IndexedDB(사진 포함), localStorage는 즉시 복구 가능한 경량 fallback이다.
// 3) 배열형 데이터는 항목 id 단위, 일반 map은 key 단위, timetable은 10분 slot 단위로 버전 관리한다.
// 4) 삭제는 tombstone으로 남겨 오래된 탭/기기가 삭제 항목을 되살리지 못하게 한다.
// 5) 클라우드 저장은 updated_at CAS(낙관적 잠금)만 사용한다. 충돌 시 재조회→병합→재시도한다.
// 6) 네트워크 복귀 시 현재 메모리를 바로 업로드하지 않고 반드시 서버 최신본과 먼저 병합한다.
const SYNC_SCHEMA = 3;
// v3는 새 IndexedDB를 사용하고, 최초 1회만 v2 IndexedDB를 읽어 마이그레이션한다.
const IDB_NAME = "studyos_v3";
const LEGACY_IDB_NAME = "studyos_v2";
const IDB_STORE = "state";
const IDB_KEY = "main";
const CLIENT_ID_KEY = "studyos_client_id_v2";
const ARRAY_ENTITY_FIELDS = ["wrongs", "plans2", "goalItems", "analogRecords"];
const MAP_ENTITY_FIELDS = ["plans", "folderNames", "weekGoals", "monthGoals", "nightNotes", "schoolDays", "timeLabels"];
const TIMETABLE_FIELD = "timetable";

function makeRandomId() {
  try { return crypto.randomUUID(); }
  catch { return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`; }
}
function getClientId() {
  try {
    let id = localStorage.getItem(CLIENT_ID_KEY);
    if (!id) {
      id = makeRandomId();
      localStorage.setItem(CLIENT_ID_KEY, id);
    }
    return id;
  } catch { return makeRandomId(); }
}
const CLIENT_ID = getClientId();
const SESSION_ID = makeRandomId();
let lastVersionMs = 0;
let versionCounter = 0;

function nextSyncVersion() {
  const now = Date.now();
  if (now === lastVersionMs) versionCounter += 1;
  else { lastVersionMs = now; versionCounter = 0; }
  return `${String(now).padStart(15,"0")}:${String(versionCounter).padStart(6,"0")}:${CLIENT_ID}:${SESSION_ID}`;
}
function legacyVersion(ms=0, source="legacy") {
  const n = Number(ms)||0;
  return `${String(Math.max(0,Math.floor(n))).padStart(15,"0")}:000000:${source}:legacy`;
}
function cmpVersion(a="", b="") {
  if (a === b) return 0;
  return a > b ? 1 : -1;
}
function maxVersion(...values) {
  return values.reduce((best,v)=>cmpVersion(v||"",best||"")>0?(v||""):best, "");
}
function entityKey(field, id) { return `${field}:${String(id)}`; }
function timetableSlotKey(date, slot) { return `timetable:${date}:${String(slot)}`; }
function timetableDayDeleteKey(date) { return `timetable-day:${date}`; }
function hasOwn(obj,key){ return Object.prototype.hasOwnProperty.call(obj||{},key); }

function normalizeDataShape(d) {
  const src = d && typeof d === "object" ? d : {};
  return {
    ...initialData,
    ...src,
    timetable: src.timetable || {},
    plans: src.plans || {},
    wrongs: Array.isArray(src.wrongs) ? src.wrongs : [],
    folderNames: src.folderNames || {},
    weekGoals: src.weekGoals || {},
    monthGoals: src.monthGoals || {},
    goalItems: Array.isArray(src.goalItems) ? src.goalItems : [],
    analogRecords: Array.isArray(src.analogRecords) ? src.analogRecords : [],
    nightNotes: src.nightNotes || {},
    schoolDays: src.schoolDays || {},
    timeLabels: src.timeLabels || {},
    plans2: Array.isArray(src.plans2) ? src.plans2 : [],
  };
}
function syncSchemaOf(d){ return Number(d?._sync?.schema)||0; }
function isSyncCurrent(d) { return syncSchemaOf(d) === SYNC_SCHEMA; }
function itemId(item, index, field) {
  if (item && item.id !== undefined && item.id !== null) return String(item.id);
  let text = "";
  try { text = JSON.stringify(item); } catch { text = String(item); }
  let h = 2166136261;
  for (let i=0;i<text.length;i++) { h ^= text.charCodeAt(i); h = Math.imul(h,16777619); }
  return `legacy-${field}-${index}-${(h>>>0).toString(36)}`;
}
function isEffectivelyEmpty(d) {
  if (!d) return true;
  return (
    Object.keys(d.timetable||{}).every(date=>Object.keys(d.timetable?.[date]||{}).length===0) &&
    Object.keys(d.plans||{}).length===0 &&
    (d.wrongs||[]).length===0 &&
    (d.plans2||[]).length===0 &&
    (d.goalItems||[]).length===0 &&
    (d.analogRecords||[]).length===0 &&
    Object.keys(d.nightNotes||{}).length===0 &&
    Object.keys(d.folderNames||{}).length===0 &&
    Object.keys(d.weekGoals||{}).length===0 &&
    Object.keys(d.monthGoals||{}).length===0
  );
}

// v1/v2/구버전 데이터를 v3 메타데이터로 감싼다. 사용자 데이터 값 자체는 바꾸지 않는다.
function ensureSyncMeta(raw, source="local") {
  const d = normalizeDataShape(raw);
  if (isSyncCurrent(d)) {
    return {
      ...d,
      _sync: {
        schema: SYNC_SCHEMA,
        entries: {...(d._sync.entries||{})},
        tombstones: {...(d._sync.tombstones||{})},
        lastChangeAt: Number(d._sync.lastChangeAt)||Number(d._syncedAt)||0,
        migratedFromLegacy: !!d._sync.migratedFromLegacy,
      },
    };
  }

  const oldSync = d._sync && typeof d._sync === "object" ? d._sync : {};
  const oldEntries = oldSync.entries || {};
  const oldTombstones = oldSync.tombstones || {};
  const baseMs = Number(oldSync.lastChangeAt)||Number(d._syncedAt)||0;
  const fallbackVersion = legacyVersion(baseMs, source);
  const entries = {};
  const tombstones = {};

  for (const field of ARRAY_ENTITY_FIELDS) {
    (d[field]||[]).forEach((item,i)=>{
      const id=itemId(item,i,field);
      const key=entityKey(field,id);
      entries[key]=oldEntries[key]||fallbackVersion;
    });
    const prefix=`${field}:`;
    for(const [key,v] of Object.entries(oldTombstones)) if(key.startsWith(prefix)) tombstones[key]=v||fallbackVersion;
  }

  for (const field of MAP_ENTITY_FIELDS) {
    Object.keys(d[field]||{}).forEach(id=>{
      const key=entityKey(field,id);
      entries[key]=oldEntries[key]||fallbackVersion;
    });
    const prefix=`${field}:`;
    for(const [key,v] of Object.entries(oldTombstones)) if(key.startsWith(prefix)) tombstones[key]=v||fallbackVersion;
  }

  // v2는 timetable을 날짜 전체 단위로 버전 관리했다. 그 버전을 각 slot에 그대로 펼쳐서 무손실 마이그레이션.
  for(const [date,slots] of Object.entries(d.timetable||{})){
    const oldDayKey=`timetable:${date}`;
    const dayVersion=oldEntries[oldDayKey]||fallbackVersion;
    for(const slot of Object.keys(slots||{})) entries[timetableSlotKey(date,slot)]=dayVersion;
  }
  for(const [key,v] of Object.entries(oldTombstones)){
    if(!key.startsWith("timetable:")) continue;
    const rest=key.slice("timetable:".length);
    // v2 tombstone은 date 하나만 있었다. v3에서는 날짜 전체 삭제 tombstone으로 승격한다.
    if(/^\d{4}-\d{2}-\d{2}$/.test(rest)) tombstones[timetableDayDeleteKey(rest)]=v||fallbackVersion;
    else tombstones[key]=v||fallbackVersion;
  }

  return {
    ...d,
    _sync: {
      schema: SYNC_SCHEMA,
      entries,
      tombstones,
      lastChangeAt: baseMs,
      migratedFromLegacy: true,
    },
  };
}

function sameValue(a,b) {
  if (a === b) return true;
  try { return stableStringify(a) === stableStringify(b); }
  catch { return false; }
}
function stableStringify(value) {
  const seen = new WeakSet();
  const walk = v => {
    if (v === null || typeof v !== "object") return v;
    if (seen.has(v)) return "[Circular]";
    seen.add(v);
    if (Array.isArray(v)) return v.map(walk);
    const out = {};
    Object.keys(v).sort().forEach(k=>{ out[k]=walk(v[k]); });
    return out;
  };
  try { return JSON.stringify(walk(value)); }
  catch { try { return JSON.stringify(value); } catch { return String(value); } }
}
function sameSnapshot(a,b) { return stableStringify(a) === stableStringify(b); }

// 모든 UI setData는 이 함수 하나를 통과한다. 화면 데이터 구조는 바꾸지 않고 메타데이터만 추가한다.
function stampLocalChanges(prevRaw, nextRaw) {
  const prev = ensureSyncMeta(prevRaw, "local");
  const next = normalizeDataShape(nextRaw);
  const entries = {...(prev._sync.entries||{})};
  const tombstones = {...(prev._sync.tombstones||{})};
  let changed = false;
  let lastChangeAt = Number(prev._sync.lastChangeAt)||0;

  const markPresent = key => {
    const v = nextSyncVersion();
    entries[key] = v;
    delete tombstones[key];
    changed = true;
    lastChangeAt = Date.now();
  };
  const markDeleted = key => {
    const v = nextSyncVersion();
    tombstones[key] = v;
    changed = true;
    lastChangeAt = Date.now();
  };

  for (const field of ARRAY_ENTITY_FIELDS) {
    const pArr = prev[field]||[], nArr = next[field]||[];
    const pMap = new Map(pArr.map((x,i)=>[itemId(x,i,field),x]));
    const nMap = new Map(nArr.map((x,i)=>[itemId(x,i,field),x]));
    const ids = new Set([...pMap.keys(), ...nMap.keys()]);
    ids.forEach(id=>{
      const key = entityKey(field,id);
      const hasP = pMap.has(id), hasN = nMap.has(id);
      if (hasP && !hasN) markDeleted(key);
      else if (!hasP && hasN) markPresent(key);
      else if (hasP && hasN && !sameValue(pMap.get(id),nMap.get(id))) markPresent(key);
    });
  }

  for (const field of MAP_ENTITY_FIELDS) {
    const pMap = prev[field]||{}, nMap = next[field]||{};
    const keys = new Set([...Object.keys(pMap), ...Object.keys(nMap)]);
    keys.forEach(id=>{
      const key = entityKey(field,id);
      const hasP = hasOwn(pMap,id), hasN = hasOwn(nMap,id);
      if (hasP && !hasN) markDeleted(key);
      else if (!hasP && hasN) markPresent(key);
      else if (hasP && hasN && !sameValue(pMap[id],nMap[id])) markPresent(key);
    });
  }

  // timetable은 날짜가 아니라 10분 slot 하나가 충돌 단위다.
  const pTT=prev.timetable||{}, nTT=next.timetable||{};
  const dates=new Set([...Object.keys(pTT),...Object.keys(nTT)]);
  dates.forEach(date=>{
    const hadDay=hasOwn(pTT,date), hasDay=hasOwn(nTT,date);
    const pDay=pTT[date]||{}, nDay=nTT[date]||{};
    if(hadDay && !hasDay) {
      // '날짜 전체 초기화'는 원격의 오래된 미확인 slot까지 되살아나지 않도록 day tombstone도 남긴다.
      markDeleted(timetableDayDeleteKey(date));
    }
    const slots=new Set([...Object.keys(pDay),...Object.keys(nDay)]);
    slots.forEach(slot=>{
      const key=timetableSlotKey(date,slot);
      const hasP=hasOwn(pDay,slot), hasN=hasOwn(nDay,slot);
      if(hasP && !hasN) markDeleted(key);
      else if(!hasP && hasN) markPresent(key);
      else if(hasP && hasN && !sameValue(pDay[slot],nDay[slot])) markPresent(key);
    });
  });

  if (!changed) return {
    ...next,
    _sync: {...prev._sync, entries, tombstones, schema:SYNC_SCHEMA},
    _syncedAt: prev._syncedAt||0,
  };

  return {
    ...next,
    _sync: {
      schema: SYNC_SCHEMA,
      entries,
      tombstones,
      lastChangeAt,
      migratedFromLegacy: false,
    },
    _syncedAt: lastChangeAt,
  };
}

function getArrayMap(d, field) {
  const arr=d[field]||[];
  const map=new Map();
  arr.forEach((x,i)=>map.set(itemId(x,i,field),x));
  return {arr,map};
}
function collectMetaIds(sync, field) {
  const prefix=`${field}:`;
  const ids=[];
  for (const k of Object.keys(sync.entries||{})) if(k.startsWith(prefix)) ids.push(k.slice(prefix.length));
  for (const k of Object.keys(sync.tombstones||{})) if(k.startsWith(prefix)) ids.push(k.slice(prefix.length));
  return ids;
}
function collectTimetableSlotIds(d){
  const ids=[];
  for(const [date,slots] of Object.entries(d.timetable||{})){
    for(const slot of Object.keys(slots||{})) ids.push(`${date}:${slot}`);
  }
  const prefix="timetable:";
  for(const k of Object.keys(d._sync?.entries||{})) if(k.startsWith(prefix)) ids.push(k.slice(prefix.length));
  for(const k of Object.keys(d._sync?.tombstones||{})) if(k.startsWith(prefix)) ids.push(k.slice(prefix.length));
  return ids;
}
function splitTimetableSlotId(id){
  const m=String(id).match(/^(\d{4}-\d{2}-\d{2}):(.*)$/);
  return m ? {date:m[1],slot:m[2]} : null;
}

// 최신 스냅샷 하나를 고르는 대신 각 엔티티/slot을 독립적으로 병합한다.
function mergeSyncData(aRaw,bRaw) {
  const a=ensureSyncMeta(aRaw,"local"), b=ensureSyncMeta(bRaw,"cloud");
  const out=normalizeDataShape(a);
  const entries={};
  const tombstones={};

  for (const field of ARRAY_ENTITY_FIELDS) {
    const A=getArrayMap(a,field), B=getArrayMap(b,field);
    const order=[];
    [...A.map.keys(),...B.map.keys(),...collectMetaIds(a._sync,field),...collectMetaIds(b._sync,field)].forEach(id=>{
      if(!order.includes(id)) order.push(id);
    });
    const result=[];
    order.forEach(id=>{
      const key=entityKey(field,id);
      const ae=a._sync.entries?.[key]||"", be=b._sync.entries?.[key]||"";
      const at=a._sync.tombstones?.[key]||"", bt=b._sync.tombstones?.[key]||"";
      const ev=maxVersion(ae,be), tv=maxVersion(at,bt);
      if(ev) entries[key]=ev;
      if(tv) tombstones[key]=tv;
      if(tv && cmpVersion(tv,ev)>=0) return;

      let chosen=null;
      if(cmpVersion(ae,be)>0) chosen=A.map.get(id)||B.map.get(id)||null;
      else if(cmpVersion(be,ae)>0) chosen=B.map.get(id)||A.map.get(id)||null;
      else {
        const av=A.map.get(id), bv=B.map.get(id);
        if(av && bv && field==="wrongs") {
          // localStorage fallback은 사진을 빼므로 같은 버전이면 사진이 있는 쪽을 우선 복원한다.
          chosen={...bv,...av};
          if(!chosen.photo && bv.photo) chosen.photo=bv.photo;
        } else chosen=av||bv||null;
      }
      if(chosen) result.push(chosen);
    });
    out[field]=result;
  }

  for (const field of MAP_ENTITY_FIELDS) {
    const A=a[field]||{}, B=b[field]||{};
    const ids=[];
    [...Object.keys(A),...Object.keys(B),...collectMetaIds(a._sync,field),...collectMetaIds(b._sync,field)].forEach(id=>{
      if(!ids.includes(id)) ids.push(id);
    });
    const result={};
    ids.forEach(id=>{
      const key=entityKey(field,id);
      const ae=a._sync.entries?.[key]||"", be=b._sync.entries?.[key]||"";
      const at=a._sync.tombstones?.[key]||"", bt=b._sync.tombstones?.[key]||"";
      const ev=maxVersion(ae,be), tv=maxVersion(at,bt);
      if(ev) entries[key]=ev;
      if(tv) tombstones[key]=tv;
      if(tv && cmpVersion(tv,ev)>=0) return;
      if(cmpVersion(ae,be)>0) {
        if(hasOwn(A,id)) result[id]=A[id]; else if(hasOwn(B,id)) result[id]=B[id];
      } else if(cmpVersion(be,ae)>0) {
        if(hasOwn(B,id)) result[id]=B[id]; else if(hasOwn(A,id)) result[id]=A[id];
      } else {
        if(hasOwn(A,id)) result[id]=A[id]; else if(hasOwn(B,id)) result[id]=B[id];
      }
    });
    out[field]=result;
  }

  // timetable: 같은 날짜를 두 기기에서 동시에 기록해도 서로 다른 10분 slot은 둘 다 살아남는다.
  const ttResult={};
  const ttIds=[];
  [...collectTimetableSlotIds(a),...collectTimetableSlotIds(b)].forEach(id=>{ if(!ttIds.includes(id)) ttIds.push(id); });
  ttIds.forEach(id=>{
    const parsed=splitTimetableSlotId(id);
    if(!parsed) return;
    const {date,slot}=parsed;
    const key=timetableSlotKey(date,slot);
    const dayKey=timetableDayDeleteKey(date);
    const ae=a._sync.entries?.[key]||"", be=b._sync.entries?.[key]||"";
    const at=a._sync.tombstones?.[key]||"", bt=b._sync.tombstones?.[key]||"";
    const ad=a._sync.tombstones?.[dayKey]||"", bd=b._sync.tombstones?.[dayKey]||"";
    const ev=maxVersion(ae,be), tv=maxVersion(at,bt,ad,bd);
    if(ev) entries[key]=ev;
    const slotTomb=maxVersion(at,bt);
    if(slotTomb) tombstones[key]=slotTomb;
    const dayTomb=maxVersion(ad,bd);
    if(dayTomb) tombstones[dayKey]=dayTomb;
    if(tv && cmpVersion(tv,ev)>=0) return;

    const av=a.timetable?.[date]?.[slot], bv=b.timetable?.[date]?.[slot];
    let chosen;
    if(cmpVersion(ae,be)>0) chosen=av!==undefined?av:bv;
    else if(cmpVersion(be,ae)>0) chosen=bv!==undefined?bv:av;
    else chosen=av!==undefined?av:bv;
    if(chosen!==undefined){
      if(!ttResult[date]) ttResult[date]={};
      ttResult[date][slot]=chosen;
    }
  });
  // day tombstone은 slot이 하나도 없어도 보존해야 과거 기기에서 해당 날짜가 부활하지 않는다.
  const dayPrefix="timetable-day:";
  for(const key of new Set([...Object.keys(a._sync.tombstones||{}),...Object.keys(b._sync.tombstones||{})])){
    if(key.startsWith(dayPrefix)){
      const v=maxVersion(a._sync.tombstones?.[key]||"",b._sync.tombstones?.[key]||"");
      if(v) tombstones[key]=v;
    }
  }
  out.timetable=ttResult;

  const lastChangeAt=Math.max(
    Number(a._sync.lastChangeAt)||0,
    Number(b._sync.lastChangeAt)||0,
    Number(a._syncedAt)||0,
    Number(b._syncedAt)||0
  );
  out._sync={
    schema:SYNC_SCHEMA,
    entries,
    tombstones,
    lastChangeAt,
    migratedFromLegacy:!!(a._sync.migratedFromLegacy&&b._sync.migratedFromLegacy),
  };
  out._syncedAt=lastChangeAt;
  return out;
}

// localStorage는 동기식 비상 복사본. 사진 원본은 IndexedDB에 보관한다.
function stripHeavyData(d) {
  return {
    ...d,
    wrongs: (d.wrongs||[]).map(w => {
      const { photo, ...rest } = w;
      return photo ? { ...rest, _hasPhoto: true } : w;
    }),
    analogRecords: (d.analogRecords||[]).map(r => {
      const { photo, ...rest } = r;
      return photo ? { ...rest, _hasPhoto: true } : r;
    }),
  };
}
function saveFallback(d) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(stripHeavyData(d))); }
  catch(err) { console.error("localStorage fallback save failed:",err); }
}

let idbPromise=null;
function openStudyDB() {
  if(typeof indexedDB==="undefined") return Promise.reject(new Error("IndexedDB unavailable"));
  if(idbPromise) return idbPromise;
  idbPromise=new Promise((resolve,reject)=>{
    const req=indexedDB.open(IDB_NAME,1);
    req.onupgradeneeded=()=>{
      const db=req.result;
      if(!db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE);
    };
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error||new Error("IndexedDB open failed"));
    req.onblocked=()=>console.warn("IndexedDB open blocked by another old tab");
  });
  return idbPromise;
}
async function idbReadState() {
  try {
    const db=await openStudyDB();
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction(IDB_STORE,"readonly");
      const req=tx.objectStore(IDB_STORE).get(IDB_KEY);
      req.onsuccess=()=>resolve(req.result||null);
      req.onerror=()=>reject(req.error);
    });
  } catch(err) {
    console.warn("IndexedDB read failed, fallback 사용:",err);
    return null;
  }
}
async function idbReadLegacyState() {
  if(typeof indexedDB==="undefined") return null;
  try {
    const db=await new Promise((resolve,reject)=>{
      const req=indexedDB.open(LEGACY_IDB_NAME,1);
      req.onsuccess=()=>resolve(req.result);
      req.onerror=()=>reject(req.error);
    });
    if(!db.objectStoreNames.contains(IDB_STORE)){ try{db.close();}catch{} return null; }
    const value=await new Promise((resolve,reject)=>{
      const tx=db.transaction(IDB_STORE,"readonly");
      const req=tx.objectStore(IDB_STORE).get(IDB_KEY);
      req.onsuccess=()=>resolve(req.result||null);
      req.onerror=()=>reject(req.error);
    });
    try{db.close();}catch{}
    return value;
  } catch(err) {
    console.warn("legacy IndexedDB read failed:",err);
    return null;
  }
}
async function persistLocalMerged(candidateRaw) {
  const candidate=ensureSyncMeta(candidateRaw,"local");
  try {
    const db=await openStudyDB();
    let merged=candidate;
    await new Promise((resolve,reject)=>{
      const tx=db.transaction(IDB_STORE,"readwrite");
      const store=tx.objectStore(IDB_STORE);
      const getReq=store.get(IDB_KEY);
      getReq.onsuccess=()=>{
        const existing=getReq.result;
        merged=existing ? mergeSyncData(existing,candidate) : candidate;
        store.put(merged,IDB_KEY);
      };
      getReq.onerror=()=>reject(getReq.error);
      tx.oncomplete=()=>resolve();
      tx.onerror=()=>reject(tx.error);
      tx.onabort=()=>reject(tx.error||new Error("IndexedDB transaction aborted"));
    });
    saveFallback(merged);
    return merged;
  } catch(err) {
    console.warn("IndexedDB write failed, localStorage fallback 사용:",err);
    saveFallback(candidate);
    return candidate;
  }
}
async function readDurableLocal() {
  // v3 저장소가 한 번이라도 만들어졌다면 그 이후에는 v2 저장소를 다시 섞지 않는다.
  // 배포 전부터 열려 있던 오래된 탭이 v2 저장소를 수정해도 v3 데이터를 오염시킬 수 없다.
  const currentFallbackRaw=loadCurrentFallback();
  const currentIdb=await idbReadState();
  if(currentIdb){
    const primary=ensureSyncMeta(currentIdb,"local");
    return currentFallbackRaw ? mergeSyncData(primary,ensureSyncMeta(currentFallbackRaw,"local")) : primary;
  }
  if(currentFallbackRaw) return ensureSyncMeta(currentFallbackRaw,"local");

  // 최초 1회만 legacy 저장소를 읽어 v3로 마이그레이션한다.
  const legacyIdb=await idbReadLegacyState();
  const legacyFallback=loadLegacyFallback();
  if(legacyIdb && legacyFallback) return mergeSyncData(ensureSyncMeta(legacyIdb,"legacy-idb"),ensureSyncMeta(legacyFallback,"legacy-ls"));
  if(legacyIdb) return ensureSyncMeta(legacyIdb,"legacy-idb");
  if(legacyFallback) return ensureSyncMeta(legacyFallback,"legacy-ls");
  return ensureSyncMeta(initialData,"local");
}

// ── 자동 스냅샷 백업: 복구용 보조 안전망. 정상 동기화가 이것에 의존하지는 않는다. ──
const SNAPSHOT_KEY = "studyos_snapshots";
function saveDailySnapshot(d) {
  try {
    const today = todayStr();
    const raw = localStorage.getItem(SNAPSHOT_KEY);
    const snapshots = raw ? JSON.parse(raw) : {};
    const light = stripHeavyData(d);
    const currentSize = JSON.stringify(light).length;
    const existing = snapshots[today];
    if (!existing || currentSize >= (existing.size||0)) {
      snapshots[today] = { data: light, size: currentSize, savedAt: Date.now() };
    }
    const cutoff = Date.now() - 7*24*60*60*1000;
    Object.keys(snapshots).forEach(k=>{ if(snapshots[k].savedAt < cutoff) delete snapshots[k]; });
    localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(snapshots));
  } catch(err) { console.warn("snapshot save failed:",err); }
}
function listSnapshots() {
  try {
    const raw = localStorage.getItem(SNAPSHOT_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch { return {}; }
}

// ── Supabase 안전 동기화 ───────────────────────────────────────────────────────
const SUPABASE_URL = "https://xvvjvrgmgircgtpxcbzl.supabase.co";
const SUPABASE_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inh2dmp2cmdtZ2lyY2d0cHhjYnpsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODQwMDU5OTcsImV4cCI6MjA5OTU4MTk5N30.mfArU3TkTBhXHov5MKhglLTJRMf3Rxc7TKeNqXD-sjI";
const SYNC_ROW_ID = "main_v3";
const LEGACY_SYNC_ROW_ID = "main";

async function cloudLoadRow(rowId) {
  try {
    const res=await fetch(`${SUPABASE_URL}/rest/v1/study_data?id=eq.${encodeURIComponent(rowId)}&select=data,updated_at`,{
      headers:{apikey:SUPABASE_KEY,Authorization:`Bearer ${SUPABASE_KEY}`,"Accept-Profile":"public"},
      cache:"no-store",
    });
    if(!res.ok){ console.error("cloudLoad failed:",rowId,res.status,await res.text()); return {ok:false,exists:false,data:null,updatedAt:null}; }
    const json=await res.json();
    const row=json?.[0];
    return {ok:true,exists:!!row,data:row?.data||null,updatedAt:row?.updated_at||null};
  } catch(err){ console.error("cloudLoad error:",rowId,err); return {ok:false,exists:false,data:null,updatedAt:null}; }
}
function cloudLoad(){ return cloudLoadRow(SYNC_ROW_ID); }
function cloudLoadLegacy(){ return cloudLoadRow(LEGACY_SYNC_ROW_ID); }

// 내가 읽은 updated_at과 서버의 현재 updated_at이 같은 경우에만 쓰기.
// 다른 탭/기기가 먼저 저장했으면 0행 수정 → conflict → 재조회/병합한다.
async function cloudSaveCAS(d, expectedUpdatedAt, exists=true) {
  try {
    const newUpdatedAt=new Date().toISOString();
    if(!exists){
      const res=await fetch(`${SUPABASE_URL}/rest/v1/study_data?select=updated_at`,{
        method:"POST",
        headers:{
          apikey:SUPABASE_KEY,Authorization:`Bearer ${SUPABASE_KEY}`,
          "Content-Type":"application/json","Content-Profile":"public",Prefer:"return=representation"
        },
        body:JSON.stringify({id:SYNC_ROW_ID,data:d,updated_at:newUpdatedAt}),
      });
      if(res.status===409) return {ok:false,conflict:true,updatedAt:null};
      if(!res.ok){ console.error("cloud create failed:",res.status,await res.text()); return {ok:false,conflict:false,updatedAt:null}; }
      const json=await res.json();
      return {ok:true,conflict:false,updatedAt:json?.[0]?.updated_at||newUpdatedAt};
    }

    if(!expectedUpdatedAt) return {ok:false,conflict:true,updatedAt:null};
    const filter=encodeURIComponent(expectedUpdatedAt);
    const res=await fetch(`${SUPABASE_URL}/rest/v1/study_data?id=eq.${SYNC_ROW_ID}&updated_at=eq.${filter}&select=updated_at`,{
      method:"PATCH",
      headers:{
        apikey:SUPABASE_KEY,Authorization:`Bearer ${SUPABASE_KEY}`,
        "Content-Type":"application/json","Content-Profile":"public",Prefer:"return=representation"
      },
      body:JSON.stringify({data:d,updated_at:newUpdatedAt}),
    });
    if(!res.ok){ console.error("cloud CAS save failed:",res.status,await res.text()); return {ok:false,conflict:false,updatedAt:null}; }
    const json=await res.json();
    if(!Array.isArray(json)||json.length===0) return {ok:false,conflict:true,updatedAt:null};
    return {ok:true,conflict:false,updatedAt:json[0].updated_at||newUpdatedAt};
  } catch(err){ console.error("cloudSaveCAS error:",err); return {ok:false,conflict:false,updatedAt:null}; }
}

function reconcileLocalAndCloud(localRaw, cloudRaw) {
  const localSchema=syncSchemaOf(localRaw), cloudSchema=syncSchemaOf(cloudRaw);
  const local=ensureSyncMeta(localRaw,"local"), cloud=cloudRaw?ensureSyncMeta(cloudRaw,"cloud"):null;
  if(!cloud || isEffectivelyEmpty(cloud)) return {...local,_sync:{...local._sync,migratedFromLegacy:false}};
  if(isEffectivelyEmpty(local)) return {...cloud,_sync:{...cloud._sync,migratedFromLegacy:false}};

  // 최초 v3 마이그레이션에서는 현재 기기의 데이터가 존재하면 예전 전체-snapshot cloud를 무작정 섞지 않는다.
  if(localSchema<SYNC_SCHEMA && cloudSchema<SYNC_SCHEMA) return {...local,_sync:{...local._sync,migratedFromLegacy:false}};
  if(localSchema===SYNC_SCHEMA && cloudSchema<SYNC_SCHEMA) return {...local,_sync:{...local._sync,migratedFromLegacy:false}};

  // 새 기기의 구버전 localStorage와 이미 정상 운영 중인 v3 cloud가 만난 경우:
  // 구버전 로컬이 실제로 더 나중에 저장된 증거가 있을 때만 병합한다.
  if(localSchema<SYNC_SCHEMA && cloudSchema===SYNC_SCHEMA){
    const legacyTime=Number(localRaw?._sync?.lastChangeAt)||Number(localRaw?._syncedAt)||0;
    const cloudTime=Number(cloud._sync.lastChangeAt)||0;
    if(legacyTime>cloudTime) return mergeSyncData(local,cloud);
    return {...cloud,_sync:{...cloud._sync,migratedFromLegacy:false}};
  }

  if(local._sync.migratedFromLegacy && cloudSchema===SYNC_SCHEMA){
    const legacyTime=Number(localRaw?._sync?.lastChangeAt)||Number(localRaw?._syncedAt)||0;
    const cloudTime=Number(cloud._sync.lastChangeAt)||0;
    if(legacyTime>cloudTime) return mergeSyncData(local,cloud);
    return {...cloud,_sync:{...cloud._sync,migratedFromLegacy:false}};
  }

  return mergeSyncData(local,cloud);
}

async function syncDurableWithCloud(startData) {
  let local=ensureSyncMeta(startData,"local");
  for(let attempt=0;attempt<8;attempt++){
    const remote=await cloudLoad();
    if(!remote.ok) return {ok:false,data:local,reason:"network"};

    // v3 전용 row가 아직 없는 최초 마이그레이션.
    // 이 기기에 실제 기록이 있으면 그 로컬을 기준으로 시작한다.
    // 이 기기가 완전히 비어 있을 때만 구버전 main row를 가져와 새 v3 row의 시드로 사용한다.
    if(!remote.exists && isEffectivelyEmpty(local)){
      const legacy=await cloudLoadLegacy();
      if(legacy.ok && legacy.exists && legacy.data && !isEffectivelyEmpty(legacy.data)){
        local=ensureSyncMeta(legacy.data,"legacy-cloud");
        local={...local,_sync:{...local._sync,migratedFromLegacy:false}};
        local=await persistLocalMerged(local);
      }
    }

    let merged=reconcileLocalAndCloud(local,remote.data);
    merged=await persistLocalMerged(merged);

    if(remote.exists && isSyncCurrent(remote.data) && sameSnapshot(ensureSyncMeta(remote.data,"cloud"),merged)){
      saveDailySnapshot(merged);
      return {ok:true,data:merged};
    }

    const saved=await cloudSaveCAS(merged,remote.updatedAt,remote.exists);
    if(saved.ok){
      saveDailySnapshot(merged);
      return {ok:true,data:merged};
    }
    if(saved.conflict){
      local=await readDurableLocal();
      continue;
    }
    return {ok:false,data:merged,reason:"save"};
  }
  return {ok:false,data:await readDurableLocal(),reason:"conflict-loop"};
}


function todayStr() { return new Date().toISOString().slice(0,10); }
// 학습일 기준 날짜: 새벽 6시 이전이면 "어제"로 취급 (하루 공부 흐름을 06:00~다음날 06:00로 봄)
function studyDayStr() {
  const now = new Date();
  const shifted = new Date(now);
  if (now.getHours() < START_HOUR) shifted.setDate(now.getDate()-1);
  return `${shifted.getFullYear()}-${String(shifted.getMonth()+1).padStart(2,"0")}-${String(shifted.getDate()).padStart(2,"0")}`;
}
// v3 sync remains unchanged: a slot may be a legacy subject string or a linked record.
function slotPlanId(v){ return v&&typeof v==="object"&&v.planId!=null?String(v.planId):null; }
function slotSubject(v, index){
  if(typeof v==="string")return v;
  if(!v||v.kind==="empty")return null;
  return (index&&index.get(slotPlanId(v))?.subject)||v.subject||null;
}
function planIndex(data){return new Map((data.plans2||[]).filter(p=>p.status!=="deletedLog"&&!isOtherMemo(p)).map(p=>[String(p.id),p]));}
function slotMetadataIndex(data){const map=planIndex(data);for(const p of data.plans2||[])if(p.status==="deletedLog"&&p.originalPlanId!=null&&!map.has(String(p.originalPlanId)))map.set(String(p.originalPlanId),p.archivedPlan||p);return map;}
function goalCode(root){
  // Stable across sorting, devices, and carryover. Not a position in today's list.
  const str=String(root);let h=2166136261;
  for(let i=0;i<str.length;i++)h=Math.imul(h^str.charCodeAt(i),16777619);
  return (h>>>0).toString(36).toUpperCase().padStart(7,"0").slice(-5);
}
function goalCodes(data){
  const roots=new Set(),numbers=new Map();
  for(const p of data.plans2||[]){if(isOtherMemo(p))continue;const root=String(resolvePlanRoot(p));roots.add(root);const n=Number(p.goalNumber??p.archivedPlan?.goalNumber);if(Number.isInteger(n)&&n>0)numbers.set(root,n);}
  for(const day of Object.values(data.timetable||{}))for(const v of Object.values(day||{}))if(slotPlanId(v)){const root=String(v.rootId??v.planId);roots.add(root);if(!numbers.has(root)&&Number.isInteger(v.goalNumber)&&v.goalNumber>0)numbers.set(root,v.goalNumber);}
  const buckets=new Map(),result=new Map();
  for(const root of roots){const code=numbers.has(root)?String(numbers.get(root)).padStart(2,"0"):`L${goalCode(root).slice(-4)}`;if(!buckets.has(code))buckets.set(code,[]);buckets.get(code).push(root);}
  for(const [code,rs] of buckets)rs.sort().forEach((r,i)=>result.set(r,rs.length===1?code:`${code}-${i+1}`));
  return result;
}
function nextGoalNumber(data){let max=0;for(const p of data.plans2||[])if(!isOtherMemo(p))max=Math.max(max,Number(p.goalNumber??p.archivedPlan?.goalNumber)||0);for(const day of Object.values(data.timetable||{}))for(const v of Object.values(day||{}))if(slotPlanId(v))max=Math.max(max,Number(v.goalNumber)||0);return max+1;}
function slotForPlan(p){return {kind:"goal",planId:String(p.id),rootId:String(resolvePlanRoot(p)),...(p.goalNumber?{goalNumber:p.goalNumber}:{}),subject:p.subject,content:p.content};}
const emptySlot=()=>({kind:"empty"});
function calcMinutes(daySlots,data) {
  const index=data?slotMetadataIndex(data):null;
  return Object.values(daySlots||{}).filter(v=>SUBJECTS.includes(slotSubject(v,index))).length*10;
}
function calcSubjectMinutes(daySlots,data) {
  const r={},index=data?slotMetadataIndex(data):null;
  for(const v of Object.values(daySlots||{})){const sub=slotSubject(v,index);if(SUBJECTS.includes(sub))r[sub]=(r[sub]||0)+10;}
  return r;
}
function slotTime(date,slot){const d=new Date(date+"T00:00:00");d.setMinutes(START_HOUR*60+slot*10);return d.getTime();}
function slotLabel(slot){const m=(START_HOUR*60+slot*10)%1440;return `${String(Math.floor(m/60)).padStart(2,"0")}:${String(m%60).padStart(2,"0")}${slot===TOTAL_SLOTS?" (다음 날)":""}`;}
function slotKey(v){return slotPlanId(v)?`goal:${slotPlanId(v)}`:`subject:${slotSubject(v)||""}`;}
function blockAt(day,slot){const v=day[slot];if(!slotSubject(v))return null;let start=slot,end=slot+1;const key=slotKey(v);while(start>0&&slotKey(day[start-1])===key)start--;while(end<TOTAL_SLOTS&&slotKey(day[end])===key)end++;return {start,end,value:v};}
function linkedSessions(data){
  const map=new Map(),edited=[];
  for(const [date,day] of Object.entries(data.timetable||{})){
    for(let i=0;i<TOTAL_SLOTS;){const v=day[i];
      if(v&&typeof v==="object")edited.push([slotTime(date,i),slotTime(date,i+1)]);
      const id=slotPlanId(v);if(!id){i++;continue;}
      let end=i+1;while(end<TOTAL_SLOTS&&slotPlanId(day[end])===id){edited.push([slotTime(date,end),slotTime(date,end+1)]);end++;}
      const session={date,startedAt:slotTime(date,i),endedAt:slotTime(date,end),minutes:(end-i)*10,source:"paint"};
      if(!map.has(id))map.set(id,[]);map.get(id).push(session);i=end;
    }
  }
  edited.sort((a,b)=>a[0]-b[0]);const ranges=[];
  for(const r of edited){const last=ranges[ranges.length-1];if(last&&r[0]<=last[1])last[1]=Math.max(last[1],r[1]);else ranges.push([...r]);}
  return {map,ranges};
}
// Keep raw legacy sessions untouched. In derived statistics, explicit new paint/erase owns its interval.
// Untimed legacy minutes cannot be attributed to a slot; preserve them rather than guess.
function recordedPlans(data){
  const {map,ranges}=linkedSessions(data);
  const measure=p=>{
    const old=p.sessions||[], next=map.get(String(p.id))||[],legacy=[];
    let removed=0;
    for(const sess of old){const minutes=Number(sess.minutes)||0,start=Math.floor(Number(sess.startedAt)/60000)*60000,end=start+minutes*60000;
      if(!Number.isFinite(start)||minutes<=0){legacy.push(sess);continue;}
      let cursor=start;
      for(const [lo,hi] of ranges){if(hi<=cursor)continue;if(lo>=end)break;
        if(lo>cursor)legacy.push({...sess,startedAt:cursor,endedAt:Math.min(lo,end),minutes:(Math.min(lo,end)-cursor)/60000});
        const overlap=Math.max(0,Math.min(hi,end)-Math.max(lo,cursor));removed+=overlap/60000;cursor=Math.max(cursor,Math.min(hi,end));if(cursor>=end)break;
      }
      if(cursor<end)legacy.push(cursor===start? sess:{...sess,startedAt:cursor,endedAt:end,minutes:(end-cursor)/60000});
    }
    const legacyTotal=p.totalMinutes==null?old.reduce((n,x)=>n+(Number(x.minutes)||0),0):Number(p.totalMinutes)||0;
    const total=Math.max(0,legacyTotal-removed)+next.reduce((n,x)=>n+x.minutes,0);
    return {...p,totalMinutes:p.totalMinutes==null&&!old.length&&!next.length?null:total,sessions:[...legacy,...next].sort((a,b)=>a.startedAt-b.startedAt),paintMinutes:next.reduce((n,x)=>n+x.minutes,0)};
  };
  const rows=(data.plans2||[]).filter(p=>!isOtherMemo(p)).map(p=>p.status==="deletedLog"?p:measure(p)),byId=new Map(rows.filter(p=>p.status!=="deletedLog").map(p=>[String(p.id),p]));
  for(const p of rows)if(p.status==="deletedLog"&&p.archivedPlan&&!byId.has(String(p.originalPlanId)))byId.set(String(p.originalPlanId),measure(p.archivedPlan));
  return rows.map(p=>p.status==="deletedLog"?p:{...p,carryHistory:(p.carryHistory||[]).map(h=>{const source=byId.get(String(h.sourcePlanId));return source?{...h,minutes:Number(source.totalMinutes)||0,sessions:source.sessions}:h;})});
}

// ── UI 헬퍼 ───────────────────────────────────────────────────────────────────
const inp = {
  background:"#F7F1E8", border:"1px solid #E3D6C6", borderRadius:8,
  color:"#604B39", padding:"0.6rem 0.85rem", fontSize:"0.88rem",
   outline:"none", width:"100%", boxSizing:"border-box"
};

function Lbl({children}){return <div style={{color:"#826D58",fontSize:"0.68rem",marginBottom:4,textTransform:"uppercase",letterSpacing:"0.06em"}}>{children}</div>;}

function Modal({title,onClose,children,wide}) {
  return (
    <div style={{position:"fixed",inset:0,background:"rgba(73,53,37,0.45)",zIndex:999,display:"flex",alignItems:"center",justifyContent:"center",padding:"1rem"}}
      onClick={e=>e.target===e.currentTarget&&onClose()}>
      <div style={{background:"#FFFCF7",border:"1px solid #E3D6C6",borderRadius:18,padding:"1.8rem",
        maxWidth:wide?740:560,width:"100%",maxHeight:"92vh",overflowY:"auto",
        boxShadow:"0 20px 60px rgba(73,53,37,0.22)"}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:"1.4rem"}}>
          <h3 style={{color:"#604B39",margin:0,fontSize:"0.97rem",fontWeight:800}}>{title}</h3>
          <button onClick={onClose} style={{background:"none",border:"none",color:"#826D58",fontSize:"1.5rem",cursor:"pointer",lineHeight:1}}>×</button>
        </div>
        {children}
      </div>
    </div>
  );
}

function Btn({children,onClick,color="#A17C59",full,small,outline,disabled}) {
  return (
    <button disabled={disabled} onClick={onClick} style={{
      padding:small?"0.32rem 0.75rem":"0.7rem 1.3rem", width:full?"100%":undefined,
      borderRadius:8, border:outline?`1px solid ${color}50`:"none",
      background:disabled?"#E3D6C6":outline?`${color}12`:color,
      color:disabled?"#826D58":outline?color:"white",
       fontSize:small?"0.74rem":"0.87rem",
      fontWeight:700, cursor:disabled?"not-allowed":"pointer"
    }}>{children}</button>
  );
}

function Tag({code}) {
  const c=ALL_ERROR_CODES[code]||{color:"#806D5C"};
  return <span style={{background:`${c.color}20`,color:c.color,border:`1px solid ${c.color}40`,
    borderRadius:99,padding:"0.13rem 0.5rem",fontSize:"0.7rem",
    fontFamily:"'JetBrains Mono',monospace",fontWeight:700}}>{code}</span>;
}





// ── 계획 시스템 ────────────────────────────────────────────────────────────────
// 계획 아이템: { id, date, subject, content, difficulty, focusTarget, status, note }
// status: "todo" | "done" | "failed"
const DIFFICULTY_LABEL = ["","매우쉬움","쉬움","보통","어려움","매우어려움"];
const DIFFICULTY_COLOR = ["","#22c55e","#84cc16","#f59e0b","#f97316","#ef4444"];

function nextDay(dateStr) {
  const d = new Date(dateStr); d.setDate(d.getDate()+1);
  return d.toISOString().slice(0,10);
}

// 계획의 "원본" id를 찾는다 — rootId가 있으면 그대로, 없는 예전 데이터는
// 이월 id 패턴("원본id_m_날짜_m_날짜...")을 전부 벗겨내서 최초 id로 역추적.
// 이월이 몇 번을 거치든(체인이 아무리 길어도) 같은 계획으로 묶여서 중복 집계를 막는다.
function resolvePlanRoot(p){
  if(p.rootId) return p.rootId;
  let base = String(p.id);
  let m;
  while((m = base.match(/^(.+)_m_\d{4}-\d{2}-\d{2}$/))) base = m[1];
  return base;
}

// App-local clipboard stores only goal definitions, never time slots or study results.
const PLAN_CLIPBOARD_KEY="studyos_plan_clipboard_v1";
function copyableGoal(p){return !!p&&p.status!=="deletedLog"&&p.subject!==MEMO_SUBJECT&&!isOtherMemo(p)&&typeof p.subject==="string"&&typeof p.content==="string"&&!!p.content.trim();}
function goalTemplate(p){
  if(!copyableGoal(p))return null;
  const num=v=>v==null||v===""||!Number.isFinite(Number(v))||Number(v)<0?null:Number(v);
  return {subject:p.subject,content:p.content,activity:typeof p.activity==="string"?p.activity:"",targetQty:num(p.targetQty),expectedMinutes:num(p.expectedMinutes)};
}
function normalizeGoalClipboard(raw){
  if(!raw||raw.version!==1||!Array.isArray(raw.goals))return null;
  const goals=raw.goals.map(goalTemplate).filter(Boolean);
  return goals.length?{version:1,sourceDate:typeof raw.sourceDate==="string"?raw.sourceDate:"",goals}:null;
}
let goalClipboardMemory=null;
function loadGoalClipboard(){try{return normalizeGoalClipboard(JSON.parse(localStorage.getItem(PLAN_CLIPBOARD_KEY)||"null"))||goalClipboardMemory;}catch{return goalClipboardMemory;}}
function appendGoalTemplates(data,templates,date,ids){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return data;
  const list=data.plans2||[],used=new Set(list.map(p=>String(p.id)));
  let number=nextGoalNumber(data);
  const added=[];
  templates.forEach((raw,i)=>{
    const t=goalTemplate(raw),id=ids[i];
    if(!t||!id||used.has(String(id)))return;
    used.add(String(id));
    added.push({...t,id,rootId:id,date,goalNumber:number++,status:"todo",originalTargetQty:t.targetQty,originalExpectedMinutes:t.expectedMinutes,actualQty:null,qualityCorrect:null,qualityTotal:null,totalMinutes:0,sessions:[]});
  });
  // Existing plans, timetable (including filler slots), and all other data remain untouched.
  return added.length?{...data,plans2:[...list,...added]}:data;
}

function PlanForm({onSave, onClose, editData, defaultDate, defaultSubject}) {
  const [date,setDate]=useState(editData?.date||defaultDate||todayStr());
  const [subject,setSubject]=useState(editData?.subject||defaultSubject||"수학");
  const [content,setContent]=useState(editData?.content||"");
  const [activity,setActivity]=useState(editData?.activity||"");
  const [targetQty,setTargetQty]=useState(editData?.targetQty??"");
  const [expectedMinutes,setExpectedMinutes]=useState(editData?.expectedMinutes??"");
  const [actualQty,setActualQty]=useState(editData?.actualQty??"");
  const [qualityCorrect,setQualityCorrect]=useState(editData?.qualityCorrect??"");
  const [qualityTotal,setQualityTotal]=useState(editData?.qualityTotal??"");

  const memoMode=subject===MEMO_SUBJECT;
  const legacyOther=!!editData&&isOtherPlan(editData)&&!isOtherMemo(editData);
  return (
    <Modal title={memoMode?(editData?"기타 메모 수정":"기타 메모 추가"):(editData?"계획 수정":"계획 추가")} onClose={onClose}>
      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10,marginBottom:"0.9rem"}}>
        <div>
          <Lbl>날짜</Lbl>
          <input type="date" value={date} disabled={legacyOther} onChange={e=>setDate(e.target.value)} style={inp}/>
        </div>
        <div>
          <Lbl>과목</Lbl>
          <select value={subject} disabled={!!editData&&isOtherPlan(editData)} onChange={e=>setSubject(e.target.value)} style={inp}>
            {(editData&&!isOtherPlan(editData)?STUDY_SUBJECTS:SUBJECTS).map(s=><option key={s} value={s}>{s}{s===MEMO_SUBJECT?" (메모)":""}</option>)}
            </select>
        </div>
      </div>
      <div style={{marginBottom:"1.2rem"}}>
        <Lbl>{memoMode?"메모":"할 내용"}</Lbl>
        <textarea value={content} onChange={e=>setContent(e.target.value)} rows={3}
          style={{...inp,resize:"vertical"}} placeholder={memoMode?"오늘 해야 할 일":"예: 수학의 정석 미적분 p.120~150 풀기"}/>
      </div>
      {!memoMode&&<div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:9,marginBottom:12}}>
        <div><Lbl>학습 활동 (선택)</Lbl><select style={inp} value={activity} onChange={e=>setActivity(e.target.value)}><option value="">일반 계획</option>{ACTIVITIES.map(a=><option key={a}>{a}</option>)}</select></div>
        <div><Lbl>목표량 {activity==="문제 풀이"?"(문제)":"(쪽)"}</Lbl><input style={inp} type="number" min="0" value={targetQty} onChange={e=>setTargetQty(e.target.value)} placeholder="예: 20"/></div>
        <div><Lbl>전체 예상 시간 (분)</Lbl><input style={inp} type="number" min="0" value={expectedMinutes} onChange={e=>setExpectedMinutes(e.target.value)} placeholder="예: 90"/></div>
        <div><Lbl>실제 완료량 (수정 가능)</Lbl><input style={inp} type="number" min="0" value={actualQty} onChange={e=>setActualQty(e.target.value)} placeholder="완료 후 입력"/></div>
        <div><Lbl>맞힌 수 / 인출 성공 수 (선택)</Lbl><input style={inp} type="number" min="0" value={qualityCorrect} onChange={e=>setQualityCorrect(e.target.value)}/></div>
        <div><Lbl>확인한 총수 (선택)</Lbl><input style={inp} type="number" min="0" value={qualityTotal} onChange={e=>setQualityTotal(e.target.value)}/></div>
      </div>}
      <Btn full onClick={()=>{
        if(!content.trim())return;
        const id=editData?.id||`${Date.now()}-${makeRandomId()}`;
        if(memoMode){
          // Old other-subject plans retain all historical fields; only their text can be edited.
          onSave(legacyOther?{...editData,content:content.trim()}:{id,date,subject:MEMO_SUBJECT,content:content.trim(),memoOnly:true,status:"memo"});
          onClose();return;
        }
        // 수정 시 기존 필드(진행상태, 누적시간, 세션기록, 실패사유 등)를 그대로 유지하고
        // 날짜/과목/내용만 덮어씀 — 수정할 때마다 시간이 초기화되던 버그 수정
        onSave({...(editData||{}), id,date,subject,content,activity,
          targetQty:targetQty===""?null:Number(targetQty), expectedMinutes:expectedMinutes===""?null:Number(expectedMinutes),
          actualQty:actualQty===""?null:Number(actualQty), qualityCorrect:qualityCorrect===""?null:Number(qualityCorrect),
          qualityTotal:qualityTotal===""?null:Number(qualityTotal),
          originalTargetQty:editData?.originalTargetQty??(targetQty===""?null:Number(targetQty)),
          originalExpectedMinutes:editData?.originalExpectedMinutes??(expectedMinutes===""?null:Number(expectedMinutes)),
          rootId:editData?resolvePlanRoot(editData):id,status:editData?.status||"todo"});
        onClose();
      }}>저장</Btn>
    </Modal>
  );
}

// ── 계획 정리/사유 태깅 ──────────────────────────────────────────────────────────
function ReasonPickerModal({title, reasons, onSelect, onClose, help}) {
  return (
    <Modal title={title} onClose={onClose}>
      {help&&<div style={{color:"#806D5C",fontSize:"0.76rem",lineHeight:1.55,marginBottom:10}}>{help}</div>}
      <div style={{display:"flex",flexDirection:"column",gap:8}}>
        {Object.entries(reasons).map(([code,r])=>(
          <button key={code} onClick={()=>onSelect(code)} style={{
            display:"flex",flexDirection:"column",alignItems:"flex-start",gap:2,
            padding:"0.7rem 0.9rem",borderRadius:9,cursor:"pointer",textAlign:"left",
            border:`1px solid ${r.color}40`,background:`${r.color}12`
          }}>
            <span style={{color:r.color,fontWeight:700,fontSize:"0.85rem"}}>{r.label}</span>
            <span style={{color:"#806D5C",fontSize:"0.72rem"}}>{r.desc}</span>
          </button>
        ))}
      </div>
    </Modal>
  );
}

function BatchPlanReviewModal({date, plans, onApply, onClose}) {
  const eligible=plans.filter(p=>p.status!=="done"&&p.status!=="deletedLog");
  const defaultIdsFor=mode=>eligible.filter(p=>mode==="failed"?(p.status==="todo"||!p.failReason):p.status==="todo").map(p=>String(p.id));
  const [mode,setMode]=useState("failed");
  const [selected,setSelected]=useState(()=>new Set(defaultIdsFor("failed")));
  const [reason,setReason]=useState("");
  const reasons=mode==="failed"?FAIL_REASONS:DELETE_REASONS;

  function changeMode(next){
    setMode(next);
    setReason("");
    setSelected(new Set(defaultIdsFor(next)));
  }
  function toggle(id){
    const k=String(id);
    setSelected(prev=>{
      const n=new Set(prev);
      if(n.has(k))n.delete(k);else n.add(k);
      return n;
    });
  }
  const selectedCount=selected.size;
  const allSelected=eligible.length>0&&selectedCount===eligible.length;

  return (
    <Modal title={`🧹 ${date} 계획 일괄 정리`} onClose={onClose} wide>
      <div style={{color:"#806D5C",fontSize:"0.77rem",lineHeight:1.6,marginBottom:10}}>
        하루의 실패 원인이 같다면 <b style={{color:"#604B39"}}>계획들을 한 번에 선택하고 사유는 한 번만</b> 누르면 돼.
      </div>
      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:6,marginBottom:12}}>
        <button onClick={()=>changeMode("failed")} style={{padding:"0.55rem",borderRadius:8,cursor:"pointer",fontWeight:800,fontSize:"0.78rem",border:`1px solid ${mode==="failed"?"#ef444460":"#E3D6C6"}`,background:mode==="failed"?"#ef444418":"#FFFCF7",color:mode==="failed"?"#ef4444":"#806D5C"}}>❌ 실패 → 내일로</button>
        <button onClick={()=>changeMode("deleted")} style={{padding:"0.55rem",borderRadius:8,cursor:"pointer",fontWeight:800,fontSize:"0.78rem",border:`1px solid ${mode==="deleted"?"#f59e0b60":"#E3D6C6"}`,background:mode==="deleted"?"#f59e0b18":"#FFFCF7",color:mode==="deleted"?"#f59e0b":"#806D5C"}}>🗑 계획 삭제</button>
      </div>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:6}}>
        <span style={{color:"#806D5C",fontSize:"0.7rem"}}>대상 계획 {selectedCount}/{eligible.length}</span>
        <button onClick={()=>setSelected(allSelected?new Set():new Set(eligible.map(p=>String(p.id))))} style={{background:"none",border:"none",color:"#AD8A69",fontSize:"0.7rem",cursor:"pointer"}}>{allSelected?"전체 해제":"전체 선택"}</button>
      </div>
      <div style={{maxHeight:240,overflowY:"auto",display:"flex",flexDirection:"column",gap:5,marginBottom:12}}>
        {eligible.length===0&&<div style={{color:"#826D58",fontSize:"0.8rem",padding:"1rem",textAlign:"center"}}>정리할 미완료 계획이 없어.</div>}
        {eligible.map(p=>{
          const checked=selected.has(String(p.id));
          const c=SUBJECT_COLORS[p.subject];
          const oldReason=p.failReason?FAIL_REASONS[p.failReason]:null;
          return <button key={p.id} onClick={()=>toggle(p.id)} style={{display:"flex",alignItems:"center",gap:8,textAlign:"left",padding:"0.55rem 0.65rem",borderRadius:8,cursor:"pointer",background:checked?"#A17C5912":"#FFFCF7",border:`1px solid ${checked?"#A17C5940":"#E3D6C6"}`}}>
            <span style={{width:17,height:17,borderRadius:4,border:`1px solid ${checked?"#A17C59":"#D5C4B0"}`,background:checked?"#A17C59":"transparent",color:"white",fontSize:"0.68rem",display:"inline-flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>{checked?"✓":""}</span>
            <span style={{color:c?.text||"#8A6649",fontSize:"0.72rem",fontWeight:800,flexShrink:0}}>{p.subject}</span>
            <span style={{color:"#604B39",fontSize:"0.76rem",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap",flex:1}}>{p.content}</span>
            {p.status==="failed"&&<span style={{color:oldReason?.color||"#ef4444",fontSize:"0.62rem",flexShrink:0}}>{oldReason?.label||"사유 미분류"}</span>}
          </button>;
        })}
      </div>
      <div style={{color:"#806D5C",fontSize:"0.7rem",marginBottom:6}}>공통 사유 — 한 번만 선택</div>
      <div style={{display:"grid",gridTemplateColumns:"repeat(2,minmax(0,1fr))",gap:6,marginBottom:12}}>
        {Object.entries(reasons).map(([code,r])=>(
          <button key={code} onClick={()=>setReason(code)} style={{padding:"0.55rem 0.6rem",borderRadius:8,cursor:"pointer",textAlign:"left",border:`1px solid ${reason===code?r.color+"80":"#E3D6C6"}`,background:reason===code?r.color+"18":"#FFFCF7"}}>
            <div style={{color:reason===code?r.color:"#806D5C",fontSize:"0.73rem",fontWeight:800}}>{r.label}</div>
            <div style={{color:"#826D58",fontSize:"0.61rem",marginTop:1}}>{r.desc}</div>
          </button>
        ))}
      </div>
      <Btn full disabled={!reason||selectedCount===0} color={mode==="failed"?"#ef4444":"#f59e0b"} onClick={()=>{onApply([...selected],mode,reason);onClose();}}>{mode==="failed"?`선택 ${selectedCount}개 실패 처리 + 이월`:`선택 ${selectedCount}개 삭제`}</Btn>
    </Modal>
  );
}

// 계획의 공부 시간 세션들을 직접 보고 수정/삭제/추가하는 모달
// 세션 시각을 바꾸면 총 시간(totalMinutes)과 타임테이블 슬롯 색칠까지 전부 다시 계산해서 맞춰줌
function timeToMinutesOfDay(hhmm){ const [h,m]=hhmm.split(":").map(Number); return h*60+m; }
function minutesOfDayToTime(mins){ const h=Math.floor(mins/60)%24, m=mins%60; return `${String(h).padStart(2,"0")}:${String(m).padStart(2,"0")}`; }

function SessionEditModal({plan, onSave, onClose}) {
  const originalSessions=useRef(plan.sessions||[]);
  const [sessions,setSessions]=useState(()=>
    (plan.sessions||[]).map(s=>{
      const start=new Date(s.startedAt);
      const end=new Date(s.endedAt||s.startedAt+s.minutes*60000);
      return {
        date: s.date || start.toISOString().slice(0,10),
        _original:s,
        startTime: `${String(start.getHours()).padStart(2,"0")}:${String(start.getMinutes()).padStart(2,"0")}`,
        endTime: `${String(end.getHours()).padStart(2,"0")}:${String(end.getMinutes()).padStart(2,"0")}`,
      };
    })
  );

  function updateSession(i, field, value){
    setSessions(list=>list.map((s,idx)=>idx===i?{...s,[field]:value}:s));
  }
  function deleteSession(i){
    setSessions(list=>list.filter((_,idx)=>idx!==i));
  }
  function addSession(){
    setSessions(list=>[...list, {date:plan.date, startTime:"09:00", endTime:"10:00"}]);
  }

  function sessionMinutes(s){
    let start=timeToMinutesOfDay(s.startTime), end=timeToMinutesOfDay(s.endTime);
    if(end<=start) end+=1440; // 자정 넘긴 세션(예: 23:30~00:20)
    return end-start;
  }

  const totalMin = sessions.reduce((a,s)=>a+sessionMinutes(s),0);

  function handleSave(){
    // 세션 텍스트 → 실제 startedAt/endedAt(ms)로 변환
    const rebuilt = sessions.map(s=>{
      const orig=s._original;
      if(orig){const a=new Date(orig.startedAt),b=new Date(orig.endedAt||orig.startedAt+orig.minutes*60000);const fmt=t=>`${String(t.getHours()).padStart(2,"0")}:${String(t.getMinutes()).padStart(2,"0")}`;if(s.date===(orig.date||a.toISOString().slice(0,10))&&s.startTime===fmt(a)&&s.endTime===fmt(b))return orig;}
      const [sh,sm]=s.startTime.split(":").map(Number);
      const startedAt = new Date(`${s.date}T00:00:00`).getTime() + (sh*60+sm+(sh<START_HOUR?1440:0))*60000;
      const minutes = sessionMinutes(s);
      const endedAt = startedAt + minutes*60000;
      return { date:s.date, startedAt, endedAt, minutes };
    });
    if(!sameValue(plan.sessions||[],originalSessions.current)){alert("다른 기기에서 기존 기록이 변경되었어. 다시 열어서 수정해줘.");return;}
    onSave(rebuilt,originalSessions.current);
    onClose();
  }

  return (
    <Modal title="기존 공부 시간 기록 수정" onClose={onClose} wide>
      <p style={{color:"#806D5C",fontSize:"0.78rem",marginBottom:"1rem",lineHeight:1.6}}>
        기존 세션을 보존하고 수정하는 화면이야. 새 색칠 기록은 타임테이블에서 수정해. 새로 색칠한 칸과 다른 목표의 기록은 이 화면에서 덮어쓰지 않아.
      </p>
      {(plan.carryHistory||[]).length>0&&<div style={{background:"#F1E7DA",border:"1px solid #D6C5B3",borderRadius:9,padding:"0.7rem",marginBottom:12}}>
        <div style={{color:"#9B701C",fontWeight:800,fontSize:"0.78rem",marginBottom:5}}>이월된 이전 공부 기록 (읽기 전용)</div>
        {(plan.carryHistory||[]).map((h,i)=><div key={h.sourcePlanId||i} style={{color:"#715A46",fontSize:"0.72rem",padding:"0.25rem 0"}}>
          {h.date} · {Number(h.minutes)||0}분 · 부분 수행 {h.actualQty??"—"} · 별점 {h.planRating??"미평가"}
          {(h.sessions||[]).map((ss,j)=><div key={j} style={{color:"#826D58",paddingLeft:10}}>
            {new Date(ss.startedAt).toLocaleTimeString("ko-KR",{hour:"2-digit",minute:"2-digit"})} ~ {new Date(ss.endedAt||ss.startedAt+ss.minutes*60000).toLocaleTimeString("ko-KR",{hour:"2-digit",minute:"2-digit"})} ({ss.minutes}분)
          </div>)}
        </div>)}
      </div>}
      <div style={{display:"flex",flexDirection:"column",gap:8,marginBottom:"1rem"}}>
        {sessions.length===0&&<div style={{color:"#8D7966",fontSize:"0.82rem",textAlign:"center",padding:"1rem 0"}}>기록된 세션이 없어</div>}
        {sessions.map((s,i)=>(
          <div key={i} style={{background:"#F7F1E8",border:"1px solid #E3D6C6",borderRadius:9,padding:"0.6rem 0.7rem",display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}>
            <input type="date" value={s.date} onChange={e=>updateSession(i,"date",e.target.value)} style={{...inp,width:"auto",flex:"1 1 130px",padding:"0.4rem 0.5rem",fontSize:"0.78rem"}}/>
            <input type="time" value={s.startTime} onChange={e=>updateSession(i,"startTime",e.target.value)} style={{...inp,width:"auto",flex:"1 1 90px",padding:"0.4rem 0.5rem",fontSize:"0.78rem"}}/>
            <span style={{color:"#826D58",fontSize:"0.78rem"}}>~</span>
            <input type="time" value={s.endTime} onChange={e=>updateSession(i,"endTime",e.target.value)} style={{...inp,width:"auto",flex:"1 1 90px",padding:"0.4rem 0.5rem",fontSize:"0.78rem"}}/>
            <span style={{color:"#f59e0b",fontSize:"0.76rem",fontWeight:700,minWidth:60,textAlign:"right"}}>{Math.floor(sessionMinutes(s)/60)}h {sessionMinutes(s)%60}m</span>
            <button onClick={()=>deleteSession(i)} style={{background:"none",border:"none",color:"#8D7966",cursor:"pointer",fontSize:"0.85rem"}}>×</button>
          </div>
        ))}
      </div>
      <Btn small outline color="#A17C59" onClick={addSession}>+ 세션 직접 추가</Btn>
      <div style={{marginTop:"1rem",paddingTop:"0.9rem",borderTop:"1px solid #E3D6C6",display:"flex",justifyContent:"space-between",alignItems:"center"}}>
        <span style={{color:"#806D5C",fontSize:"0.8rem"}}>합계</span>
        <span style={{color:"#f59e0b",fontSize:"0.95rem",fontWeight:800}}>{Math.floor(totalMin/60)}h {totalMin%60}m</span>
      </div>
      <div style={{marginTop:"1rem"}}>
        <Btn full onClick={handleSave}>저장</Btn>
      </div>
    </Modal>
  );
}

function PlanRatingModal({plan,onConfirm,onClose}) {
  const [score,setScore]=useState(Number(plan.planRating)||0);
  const [qty,setQty]=useState(plan.actualQty??plan.targetQty??"");
  return <Modal title="목표 달성 평가" onClose={onClose}>
    <div style={{color:"#806D5C",marginBottom:14}}>이 목표의 실행을 5점 만점으로 평가해줘.</div>
    <div style={{display:"flex",justifyContent:"center",gap:9,marginBottom:18}}>
      {[1,2,3,4,5].map(n=><button key={n} onClick={()=>setScore(n)}
        aria-label={`${n}점`} style={{border:"none",background:"transparent",fontSize:"2rem",
        color:n<=score?"#f59e0b":"#D5C4B0",cursor:"pointer"}}>★</button>)}
    </div>
    {plan.activity&&<div style={{marginBottom:12}}><Lbl>실제 완료량 ({plan.activity==="문제 풀이"?"문제":"쪽"})</Lbl><input style={inp} type="number" min="0" value={qty} onChange={e=>setQty(e.target.value)}/></div>}
    <Btn full disabled={!score||(plan.activity&&(!qty||Number(qty)<Number(plan.targetQty||0)))} onClick={()=>onConfirm(score,qty===""?null:Number(qty))}>{score?"완료 저장":"별점을 선택해줘"}</Btn>
  </Modal>;
}

function PlanCard({plan,onStatus,onEdit,onDelete,activeTimer,onStopTimer,onEditSessions,measured, onChooseBlock}) {
  const [deleteModalOpen,setDeleteModalOpen]=useState(false);
  const [sessionModalOpen,setSessionModalOpen]=useState(false);
  const [completeModalOpen,setCompleteModalOpen]=useState(false);
  const [partialQty,setPartialQty]=useState(plan.actualQty??"");
  useEffect(()=>setPartialQty(plan.actualQty??""),[plan.actualQty]);
  const shown=measured||plan;
  const c=SUBJECT_COLORS[plan.subject];
  const statusStyle={todo:{bg:"#E3D6C6",color:"#806D5C",label:"예정"},done:{bg:"#22c55e20",color:"#22c55e",label:"✅ 완료"},failed:{bg:"#ef444420",color:"#ef4444",label:"❌ 실패"}}[plan.status]||{bg:"#E3D6C6",color:"#806D5C",label:"예정"};
  const isRunning=activeTimer&&activeTimer.planId===plan.id;
  const failReason=plan.failReason?FAIL_REASONS[plan.failReason]:null;
  return (
    <div style={{background:"#FFFCF7",border:`1px solid ${isRunning?(c?.bg||"#A17C59"):plan.status==="done"?"#22c55e30":plan.status==="failed"?"#ef444430":"#E3D6C6"}`,borderRadius:11,padding:"0.85rem 1rem",marginBottom:6,opacity:plan.status==="done"?0.7:1}}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:6}}>
        <div style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}}>
          <span style={{color:c?.text||"#8A6649",fontWeight:800,fontSize:"0.82rem"}}>{plan.subject}</span>
          <span style={{background:statusStyle.bg,color:statusStyle.color,fontSize:"0.7rem",padding:"0.12rem 0.5rem",borderRadius:99,fontWeight:700}}>{statusStyle.label}</span>
          {failReason&&<span style={{background:`${failReason.color}20`,color:failReason.color,fontSize:"0.66rem",padding:"0.1rem 0.45rem",borderRadius:99,fontWeight:700}}>{failReason.label}</span>}
          {plan.status==="failed"&&!failReason&&<span style={{background:"#806D5C20",color:"#806D5C",fontSize:"0.64rem",padding:"0.1rem 0.45rem",borderRadius:99,fontWeight:700}}>사유 미분류</span>}
          <button onClick={()=>setSessionModalOpen(true)} style={{background:plan.totalMinutes>0?"#f59e0b18":"transparent",border:`1px solid ${plan.totalMinutes>0?"#f59e0b40":"#D5C4B0"}`,borderRadius:99,padding:"0.1rem 0.5rem",cursor:"pointer",color:plan.totalMinutes>0?"#f59e0b":"#826D58",fontSize:"0.68rem",fontFamily:"'JetBrains Mono',monospace",fontWeight:700}}>기존 기록 {Number(plan.totalMinutes)||0}분</button>
        </div>
        <div style={{display:"flex",gap:5,flexShrink:0}}>
          <button onClick={()=>onEdit(plan)} style={{background:"none",border:"none",color:"#826D58",cursor:"pointer",fontSize:"0.7rem"}}>수정</button>
          <button onClick={()=>setDeleteModalOpen(true)} style={{background:"none",border:"none",color:"#8D7966",cursor:"pointer",fontSize:"0.82rem"}}>×</button>
        </div>
      </div>
      <div style={{color:plan.status==="done"?"#826D58":"#604B39",fontSize:"0.82rem",lineHeight:1.6,marginBottom:plan.note?6:8,textDecoration:plan.status==="done"?"line-through":"none"}}>{plan.content}</div>
      {Number(plan.planRating)>=1&&Number(plan.planRating)<=5&&<div style={{color:"#f59e0b",fontSize:"0.85rem",marginBottom:8}}>{"★".repeat(plan.planRating)}{"☆".repeat(5-plan.planRating)} <span style={{color:"#806D5C"}}>{plan.planRating}/5</span></div>}
      {plan.note&&<div style={{color:"#826D58",fontSize:"0.72rem",marginBottom:8}}>📌 {plan.note}</div>}
      {(shown.carryHistory||[]).length>0&&<div style={{color:"#9B701C",fontSize:"0.7rem",marginBottom:7}}>
        ↪ 이월 기록 {(shown.carryHistory||[]).length}회 · 이전 공부 {shown.carryHistory.reduce((n,h)=>n+(Number(h.minutes)||0),0)}분 보존 · 현재 기존 기록 {Number(plan.totalMinutes)||0}분 · 누적 부분 수행 {plan.actualQty??"—"}
      </div>}
      {<div style={{color:"#8A6649",fontSize:"0.72rem",marginBottom:7}}>{plan.activity} · 목표 {plan.targetQty??"미입력"}{plan.activity==="문제 풀이"?"문제":"쪽"} · 전체 예상 {plan.expectedMinutes??"—"}분 · 실제 {plan.actualQty??"—"}</div>}
      {plan.activity&&plan.status==="todo"&&<div style={{display:"flex",gap:5,marginBottom:8,alignItems:"center"}}><input type="number" min="0" max={plan.targetQty??undefined} placeholder="현재 완료량" value={partialQty} onChange={e=>setPartialQty(e.target.value)} style={{...inp,flex:1,minWidth:0,padding:"0.3rem"}}/><button onClick={()=>onStatus(plan.id,"todo",null,{actualQty:partialQty===""?null:Number(partialQty)})} style={{border:"1px solid #A17C5960",borderRadius:7,background:"#A17C5920",color:"#8A6649",padding:"0.35rem",cursor:"pointer"}}>부분 수행 저장</button></div>}
      {plan.status==="todo"&&<div style={{display:"flex",gap:6}}><button onClick={()=>{if(isRunning){alert("계획을 완료하려면 타이머를 먼저 정지해줘.");return;}setCompleteModalOpen(true);}} style={{flex:1,padding:"0.35rem",borderRadius:7,border:"1px solid #22c55e40",background:"#22c55e15",color:"#22c55e",fontSize:"0.75rem",fontWeight:700,cursor:"pointer"}}>✅ 완료</button><button onClick={()=>onStatus(plan.id,"failed")} style={{flex:1,padding:"0.35rem",borderRadius:7,border:"1px solid #ef444440",background:"#ef444415",color:"#ef4444",fontSize:"0.75rem",fontWeight:700,cursor:"pointer"}}>❌ 실패 → 내일로</button></div>}
      {plan.status==="failed"&&<div style={{color:"#ef4444",fontSize:"0.7rem"}}>→ {nextDay(plan.date)}로 이동됨</div>}
      {measured&&<div style={{marginTop:8,padding:8,background:"#F7F1E8",borderRadius:8,fontSize:"0.75rem",color:"#604B39"}}>
        <strong>실제 공부 {shown.totalMinutes||0}분 · 색칠 {shown.paintMinutes||0}분</strong>
        {(shown.sessions||[]).filter(s=>s.source==="paint").map((s,i)=><button key={i} onClick={()=>onChooseBlock?.(s)} style={{display:"block",width:"100%",textAlign:"left",background:"#FFFCF7",border:"1px solid #E3D6C6",borderRadius:6,padding:6,marginTop:4,color:"#604B39",cursor:"pointer"}}>{s.date} · {new Date(s.startedAt).toLocaleTimeString("ko-KR",{hour:"2-digit",minute:"2-digit"})} ~ {new Date(s.endedAt).toLocaleTimeString("ko-KR",{hour:"2-digit",minute:"2-digit"})} · {s.minutes}분 · 수정</button>)}
      </div>}
      {completeModalOpen&&<PlanRatingModal plan={plan} onConfirm={(score,qty)=>{onStatus(plan.id,"done",null,{planRating:score,actualQty:qty});setCompleteModalOpen(false);}} onClose={()=>setCompleteModalOpen(false)}/>}
      {deleteModalOpen&&<ReasonPickerModal title="🗑 이 계획을 왜 삭제해?" reasons={DELETE_REASONS} help="삭제 이유는 리포트용으로 남고, 계획 자체는 화면에서 사라져. 여러 계획은 '일괄 정리'에서 한 번에 처리할 수 있어." onSelect={code=>{onDelete(plan.id,code);setDeleteModalOpen(false);}} onClose={()=>setDeleteModalOpen(false)}/>} 
      {sessionModalOpen&&<SessionEditModal plan={{...plan,carryHistory:shown.carryHistory}} onSave={(sessions,baseline)=>{onEditSessions(plan.id,sessions,baseline);setSessionModalOpen(false);}} onClose={()=>setSessionModalOpen(false)}/>} 
    </div>
  );
}

// ── 주간/월간 상세 목표 (여러 항목, 과목별, 난이도, 완료여부) ──────────────────────
function GoalForm({onSave, onClose, editData, scope, scopeKey}) {
  const [subject,setSubject]=useState(editData?.subject||"수학");
  const [content,setContent]=useState(editData?.content||"");
  const [difficulty,setDifficulty]=useState(editData?.difficulty||3);
  const [note,setNote]=useState(editData?.note||"");
  const scopeLabel = scope==="week" ? "주간" : "월간";
  return (
    <Modal title={editData ? `${scopeLabel} 목표 수정` : `${scopeLabel} 목표 추가`} onClose={onClose}>
      <div style={{marginBottom:"0.9rem"}}>
        <Lbl>과목</Lbl>
        <select value={subject} onChange={e=>setSubject(e.target.value)} style={inp}>
          {(editData?.subject===MEMO_SUBJECT?SUBJECTS:STUDY_SUBJECTS).map(s=><option key={s}>{s}</option>)}
          <option value="전체">전체 (과목 무관)</option>
        </select>
      </div>
      <div style={{marginBottom:"0.9rem"}}>
        <Lbl>{scopeLabel} 목표 내용</Lbl>
        <textarea value={content} onChange={e=>setContent(e.target.value)} rows={3}
          style={{...inp,resize:"vertical"}} placeholder={scope==="week" ? "예: 수학 오답노트 XC 유형 전부 재풀이" : "예: 국어 문학 개념 단권화 완성"}/>
      </div>
      <div style={{marginBottom:"0.9rem"}}>
        <Lbl>난이도 — <span style={{color:DIFFICULTY_COLOR[difficulty]}}>{DIFFICULTY_LABEL[difficulty]}</span></Lbl>
        <input type="range" min={1} max={5} value={difficulty} onChange={e=>setDifficulty(Number(e.target.value))}
          style={{width:"100%",accentColor:DIFFICULTY_COLOR[difficulty]}}/>
      </div>
      <div style={{marginBottom:"1.2rem"}}>
        <Lbl>메모 (선택)</Lbl>
        <input value={note} onChange={e=>setNote(e.target.value)} style={inp} placeholder="세부 기준, 참고사항 등"/>
      </div>
      <Btn full onClick={()=>{
        if(!content.trim())return;
        onSave({id:editData?.id||Date.now(),scope,scopeKey,subject,content,difficulty,note,status:"todo"});
        onClose();
      }}>저장</Btn>
      {editData&&(
        <div style={{color:"#826D58",fontSize:"0.68rem",marginTop:8,textAlign:"center"}}>이 목표는 삭제하려면 목록에서 × 버튼을 눌러줘</div>
      )}
    </Modal>
  );
}

function GoalCard({goal,onStatus,onEdit,onDelete}) {
  const c=SUBJECT_COLORS[goal.subject] || {bg:"#A17C59",text:"#8A6649"};
  const statusStyle = {
    todo:{bg:"#E3D6C6",color:"#806D5C",label:"진행중"},
    done:{bg:"#22c55e20",color:"#22c55e",label:"✅ 달성"},
  }[goal.status]||{bg:"#E3D6C6",color:"#806D5C",label:"진행중"};
  return (
    <div style={{background:"#FFFCF7",border:`1px solid ${goal.status==="done"?"#22c55e30":"#E3D6C6"}`,
      borderRadius:11,padding:"0.8rem 1rem",marginBottom:6,opacity:goal.status==="done"?0.75:1}}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:6}}>
        <div style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}}>
          <span style={{color:c?.text,fontWeight:800,fontSize:"0.8rem"}}>{goal.subject}</span>
          <span style={{background:statusStyle.bg,color:statusStyle.color,fontSize:"0.68rem",padding:"0.1rem 0.45rem",borderRadius:99,fontWeight:700}}>{statusStyle.label}</span>
          {goal.difficulty&&<span style={{color:DIFFICULTY_COLOR[goal.difficulty],fontSize:"0.66rem"}}>난이도 {DIFFICULTY_LABEL[goal.difficulty]}</span>}
        </div>
        <div style={{display:"flex",gap:5,flexShrink:0}}>
          <button onClick={()=>onEdit(goal)} style={{background:"none",border:"none",color:"#826D58",cursor:"pointer",fontSize:"0.68rem"}}>수정</button>
          <button onClick={()=>onDelete(goal.id)} style={{background:"none",border:"none",color:"#8D7966",cursor:"pointer",fontSize:"0.8rem"}}>×</button>
        </div>
      </div>
      <div style={{color:goal.status==="done"?"#826D58":"#604B39",fontSize:"0.8rem",lineHeight:1.6,marginBottom:goal.note?5:6,textDecoration:goal.status==="done"?"line-through":"none"}}>{goal.content}</div>
      {goal.note&&<div style={{color:"#826D58",fontSize:"0.7rem",marginBottom:6}}>📌 {goal.note}</div>}
      {goal.status==="todo"&&(
        <button onClick={()=>onStatus(goal.id,"done")} style={{width:"100%",padding:"0.32rem",borderRadius:7,border:"1px solid #22c55e40",background:"#22c55e15",color:"#22c55e",fontSize:"0.72rem",fontWeight:700,cursor:"pointer"}}>✅ 달성 완료</button>
      )}
      {goal.status==="done"&&(
        <button onClick={()=>onStatus(goal.id,"todo")} style={{width:"100%",padding:"0.32rem",borderRadius:7,border:"1px solid #D5C4B0",background:"transparent",color:"#826D58",fontSize:"0.72rem",cursor:"pointer"}}>되돌리기</button>
      )}
    </div>
  );
}


// ── 오답 등록 ──────────────────────────────────────────────────────────────────
// ── 인앱 카메라 (무음 촬영) ──────────────────────────────────────────────────────
// 네이티브 카메라 앱을 거치지 않고 브라우저 안에서 직접 영상 스트림을 받아 캡처하므로
// 기기의 카메라 셔터음이 울리지 않는다 (조용한 공간에서 오답 사진 찍을 때 유용).
function InAppCamera({ onCapture, onClose }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const [ready,setReady]=useState(false);
  const [error,setError]=useState("");
  const [facing,setFacing]=useState("environment"); // environment=후면, user=전면

  useEffect(()=>{
    let cancelled=false;
    async function startStream(){
      setReady(false); setError("");
      // 기존 스트림 정리
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(t=>t.stop());
        streamRef.current = null;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 1280 } },
          audio: false
        });
        if (cancelled) { stream.getTracks().forEach(t=>t.stop()); return; }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        setReady(true);
      } catch (err) {
        setError("카메라를 열 수 없어. 브라우저 카메라 권한을 허용해줘.");
      }
    }
    startStream();
    return ()=>{
      cancelled=true;
      if (streamRef.current) streamRef.current.getTracks().forEach(t=>t.stop());
    };
  },[facing]);

  function capture(){
    const video=videoRef.current;
    if (!video || !ready) return;
    const canvas=document.createElement("canvas");
    canvas.width=video.videoWidth;
    canvas.height=video.videoHeight;
    const ctx=canvas.getContext("2d");
    ctx.drawImage(video,0,0);
    // 압축(가로 1000px, jpeg 75%)해서 용량 문제 방지
    const MAX_W=1000;
    const scale=Math.min(1, MAX_W/canvas.width);
    let finalCanvas=canvas;
    if (scale<1) {
      finalCanvas=document.createElement("canvas");
      finalCanvas.width=Math.round(canvas.width*scale);
      finalCanvas.height=Math.round(canvas.height*scale);
      finalCanvas.getContext("2d").drawImage(canvas,0,0,finalCanvas.width,finalCanvas.height);
    }
    const dataUrl=finalCanvas.toDataURL("image/jpeg",0.8);
    onCapture(dataUrl);
    if (streamRef.current) streamRef.current.getTracks().forEach(t=>t.stop());
    onClose();
  }

  function close(){
    if (streamRef.current) streamRef.current.getTracks().forEach(t=>t.stop());
    onClose();
  }

  return (
    <div style={{position:"fixed",inset:0,background:"#000",zIndex:999,display:"flex",flexDirection:"column"}}>
      <div style={{position:"relative",flex:1,overflow:"hidden",display:"flex",alignItems:"center",justifyContent:"center"}}>
        <video ref={videoRef} playsInline muted style={{width:"100%",height:"100%",objectFit:"contain",background:"#000"}}/>
        {!ready && !error && (
          <div style={{position:"absolute",color:"#806D5C",fontSize:"0.85rem"}}>카메라 여는 중...</div>
        )}
        {error && (
          <div style={{position:"absolute",color:"#ef4444",fontSize:"0.85rem",textAlign:"center",padding:"0 2rem"}}>{error}</div>
        )}
      </div>
      <div style={{background:"#FFFCF7",padding:"1rem 1.2rem",display:"flex",alignItems:"center",justifyContent:"space-between"}}>
        <button onClick={close} style={{background:"none",border:"none",color:"#806D5C",cursor:"pointer",fontSize:"0.85rem",padding:"0.5rem"}}>취소</button>
        <button onClick={capture} disabled={!ready} style={{
          width:66,height:66,borderRadius:"50%",background:ready?"white":"#826D58",
          border:"4px solid #A17C59",cursor:ready?"pointer":"default"
        }}/>
        <button onClick={()=>setFacing(f=>f==="environment"?"user":"environment")} style={{background:"none",border:"none",color:"#806D5C",cursor:"pointer",fontSize:"0.78rem",padding:"0.5rem"}}>🔄 전환</button>
      </div>
    </div>
  );
}

function compressImageFile(file, maxWidth=1400, quality=0.82) {
  return new Promise((resolve,reject)=>{
    if(!file?.type?.startsWith("image/")){ reject(new Error("이미지 파일만 가능해")); return; }
    const reader=new FileReader();
    reader.onload=ev=>{
      const img=new Image();
      img.onload=()=>{
        const scale=Math.min(1,maxWidth/img.width);
        const canvas=document.createElement("canvas");
        canvas.width=Math.max(1,Math.round(img.width*scale));
        canvas.height=Math.max(1,Math.round(img.height*scale));
        canvas.getContext("2d").drawImage(img,0,0,canvas.width,canvas.height);
        resolve(canvas.toDataURL("image/jpeg",quality));
      };
      img.onerror=()=>reject(new Error("사진을 불러오지 못했어"));
      img.src=ev.target.result;
    };
    reader.onerror=()=>reject(new Error("파일을 읽는 중 오류가 발생했어"));
    reader.readAsDataURL(file);
  });
}

function AnalogRecordsView({data,setData}) {
  const [date,setDate]=useState(studyDayStr());
  const [cameraKind,setCameraKind]=useState(null);
  const records=(data.analogRecords||[]).filter(r=>r.date===date).sort((a,b)=>(a.createdAt||0)-(b.createdAt||0));
  const groups=[["poem","✍️ 공부 시작 시"],["diary","📓 하루 공부 일기"]];

  function addRecord(kind,photo){
    if(!photo) return;
    const rec={id:`analog-${Date.now()}-${Math.random().toString(36).slice(2,8)}`,date,kind,photo,createdAt:Date.now()};
    setData(d=>({...d,analogRecords:[...(d.analogRecords||[]),rec]}));
  }
  async function pickFiles(kind,e){
    const files=[...(e.target.files||[])];
    e.target.value="";
    for(const file of files){
      try{ addRecord(kind,await compressImageFile(file)); }
      catch(err){ alert(err?.message||"사진 처리 중 오류가 발생했어."); }
    }
  }
  function removeRecord(id){
    if(!confirm("이 기록 사진을 삭제할까?")) return;
    setData(d=>({...d,analogRecords:(d.analogRecords||[]).filter(r=>r.id!==id)}));
  }

  return <div>
    <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:10,marginBottom:"1rem",flexWrap:"wrap"}}>
      <div>
        <div style={{color:"#604B39",fontWeight:900,fontSize:"1rem"}}>아날로그 기록</div>
        <div style={{color:"#826D58",fontSize:"0.72rem",marginTop:3}}>종이에 쓴 시와 공부 일기를 사진 그대로 보관해.</div>
      </div>
      <input type="date" value={date} onChange={e=>setDate(e.target.value)} style={{...inp,width:"auto"}}/>
    </div>
    {groups.map(([kind,title])=>{
      const list=records.filter(r=>r.kind===kind);
      return <div key={kind} style={{background:"#FFFCF7",border:"1px solid #E3D6C6",borderRadius:12,padding:"1rem",marginBottom:"0.9rem"}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,flexWrap:"wrap",marginBottom:"0.75rem"}}>
          <div style={{color:"#604B39",fontWeight:800,fontSize:"0.86rem"}}>{title} <span style={{color:"#826D58",fontWeight:500}}>({list.length})</span></div>
          <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>
            <label style={{display:"inline-flex",alignItems:"center",background:"#F7F1E8",border:"1px solid #E3D6C6",borderRadius:8,padding:"0.5rem 0.8rem",cursor:"pointer",color:"#806D5C",fontSize:"0.76rem",fontWeight:700}}>
              🖼️ 앨범에서 선택
              <input type="file" accept="image/*" multiple onChange={e=>pickFiles(kind,e)} style={{display:"none"}}/>
            </label>
            <button onClick={()=>setCameraKind(kind)} style={{background:"#A17C5918",border:"1px solid #A17C5940",borderRadius:8,padding:"0.5rem 0.8rem",cursor:"pointer",color:"#AD8A69",fontSize:"0.76rem",fontWeight:800}}>🔇 무음 카메라</button>
          </div>
        </div>
        {list.length===0?<div style={{color:"#343947",fontSize:"0.76rem",padding:"0.8rem 0"}}>아직 사진이 없어.</div>:
          <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(130px,1fr))",gap:8}}>
            {list.map(r=><div key={r.id} style={{position:"relative",border:"1px solid #E3D6C6",borderRadius:9,overflow:"hidden",background:"#F5EFE5"}}>
              <img src={r.photo} alt={kind==="poem"?"공부 시작 시":"공부 일기"} style={{width:"100%",height:170,objectFit:"contain",display:"block"}}/>
              <button onClick={()=>removeRecord(r.id)} style={{position:"absolute",right:5,top:5,width:26,height:26,borderRadius:99,border:"1px solid #ef444450",background:"#F5EFE5dd",color:"#ef4444",cursor:"pointer",fontWeight:900}}>×</button>
            </div>)}
          </div>}
      </div>;
    })}
    {cameraKind&&<InAppCamera onCapture={dataUrl=>addRecord(cameraKind,dataUrl)} onClose={()=>setCameraKind(null)}/>} 
  </div>;
}

function WrongForm({onSave,onClose,editData,onDelete}) {
  const [date,setDate]=useState(editData?.date||studyDayStr());
  const [subject,setSubject]=useState(editData?.subject||"수학");
  const [code,setCode]=useState(editData?.code||"XC");
  const [problem,setProblem]=useState(editData?.problem||"");
  const [cause,setCause]=useState(editData?.cause||"");
  const [fix,setFix]=useState(editData?.fix||"");
  const [photo,setPhoto]=useState(editData?.photo||null);
  const [answerText,setAnswerText]=useState(editData?.answerText||"");
  const [cameraOpen,setCameraOpen]=useState(false);

  function handlePhoto(e, setter) {
    const file=e.target.files[0]; if(!file)return;
    if(!file.type.startsWith("image/")){alert("이미지 파일만 가능해");return;}
    const reader=new FileReader();
    reader.onload=ev=>{
      // 큰 사진은 자동으로 축소+압축해서 localStorage 용량 문제를 방지
      const img=new Image();
      img.onload=()=>{
        const MAX_W=1000;
        const scale=Math.min(1, MAX_W/img.width);
        const w=Math.round(img.width*scale), h=Math.round(img.height*scale);
        const canvas=document.createElement("canvas");
        canvas.width=w; canvas.height=h;
        const ctx=canvas.getContext("2d");
        ctx.drawImage(img,0,0,w,h);
        const compressed=canvas.toDataURL("image/jpeg",0.75);
        setter(compressed);
      };
      img.onerror=()=>{ alert("사진을 불러오지 못했어. 다른 사진으로 시도해줘."); };
      img.src=ev.target.result;
    };
    reader.onerror=()=>{ alert("파일을 읽는 중 오류가 발생했어."); };
    reader.readAsDataURL(file);
  }

  return (
    <Modal title={editData?"오답 수정":"오답 등록"} onClose={onClose}>
      {/* 날짜 + 과목 */}
      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10,marginBottom:"0.9rem"}}>
        <div>
          <Lbl>날짜</Lbl>
          <input type="date" value={date} onChange={e=>setDate(e.target.value)} style={inp}/>
        </div>
        <div>
          <Lbl>과목</Lbl>
          <select value={subject} onChange={e=>setSubject(e.target.value)} style={inp}>
            {SUBJECTS.map(s=><option key={s}>{s}</option>)}
          </select>
        </div>
      </div>

      {/* 오답 코드 — 대분류별로 묶어서 버튼 선택 */}
      <div style={{marginBottom:"0.9rem"}}>
        <Lbl>오답 코드</Lbl>
        <div style={{display:"flex",flexDirection:"column",gap:8}}>
          {editData?.code && !ERROR_CODES[editData.code] && <button type="button" onClick={()=>setCode(editData.code)} style={{color:"#715A46",background:"#D6C5B3",border:"1px solid #64748b",borderRadius:8,padding:8}}>기존 코드 유지: {editData.code}</button>}
          {["XC","XM"].map(major=>{
            const ml=ERROR_MAJOR_LABEL[major];
            const codesInGroup=Object.entries(ERROR_CODES).filter(([k])=>ERROR_MAJOR[k]===major);
            return (
              <div key={major} style={{border:`1px solid ${ml.color}25`,borderRadius:9,padding:"0.5rem 0.6rem",background:`${ml.color}08`}}>
                <div style={{color:ml.color,fontSize:"0.68rem",fontWeight:800,fontFamily:"'JetBrains Mono',monospace",marginBottom:5}}>{ml.label}</div>
                <div style={{display:"flex",gap:5,flexWrap:"wrap"}}>
                  {codesInGroup.map(([k,v])=>(
                    <button key={k} onClick={()=>setCode(k)} style={{
                      padding:"0.3rem 0.65rem",borderRadius:8,cursor:"pointer",
                      border:`1px solid ${code===k?v.color:v.color+"40"}`,
                      background:code===k?v.color+"25":"transparent",
                      color:code===k?v.color:v.color+"99",
                      fontFamily:"'JetBrains Mono',monospace",fontSize:"0.72rem",fontWeight:700
                    }}>{k}</button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
        <div style={{color:ALL_ERROR_CODES[code]?.color||"#806D5C",fontSize:"0.72rem",marginTop:6}}>
          <strong>{ALL_ERROR_CODES[code]?.desc||code}</strong>{ALL_ERROR_CODES[code]?.detail?` — ${ALL_ERROR_CODES[code].detail}`:""}
        </div>
      </div>

      <div style={{marginBottom:"0.9rem"}}>
        <Lbl>문제 번호/요약 (선택)</Lbl>
        <input value={problem} onChange={e=>setProblem(e.target.value)} style={inp} placeholder="예: 3번, 함수 합성"/>
      </div>

      {/* 사진 */}
      <div style={{marginBottom:"0.9rem"}}>
        <Lbl>문제 사진 (선택)</Lbl>
        <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>
          <label style={{
            display:"inline-flex",alignItems:"center",gap:6,
            background:"#F7F1E8",border:"1px solid #E3D6C6",borderRadius:8,
            padding:"0.55rem 1rem",cursor:"pointer",
            color:"#806D5C",fontSize:"0.8rem",fontWeight:600
          }}>
            🖼️ 앨범에서 선택
            <input type="file" accept="image/*" onChange={e=>handlePhoto(e,setPhoto)} style={{display:"none"}}/>
          </label>
          <button onClick={()=>setCameraOpen(true)} style={{
            display:"inline-flex",alignItems:"center",gap:6,
            background:"#A17C5918",border:"1px solid #A17C5940",borderRadius:8,
            padding:"0.55rem 1rem",cursor:"pointer",
            color:"#AD8A69",fontSize:"0.8rem",fontWeight:600
          }}>🔇 무음 카메라</button>
        </div>
        {photo&&<div style={{marginTop:6,display:"flex",alignItems:"center",gap:8}}>
          <img src={photo} alt="미리보기" style={{height:60,borderRadius:6,border:"1px solid #E3D6C6",objectFit:"contain"}}/>
          <button onClick={()=>setPhoto(null)} style={{background:"none",border:"none",color:"#ef4444",cursor:"pointer",fontSize:"0.75rem"}}>삭제</button>
        </div>}
      </div>

      {cameraOpen&&(
        <InAppCamera onCapture={dataUrl=>setPhoto(dataUrl)} onClose={()=>setCameraOpen(false)}/>
      )}

      {/* 정답 */}
      <div style={{marginBottom:"0.9rem"}}>
        <Lbl>정답 (선택 · 문제풀이 모드에서 '답 보기'로 확인)</Lbl>
        <input value={answerText} onChange={e=>setAnswerText(e.target.value)} style={inp} placeholder="예: ③, x=3, '민중은 우매하다'는 인식 등"/>
      </div>

      <div style={{marginBottom:"0.9rem"}}>
        <Lbl>왜 틀렸나</Lbl>
        <textarea value={cause} onChange={e=>setCause(e.target.value)} rows={3}
          style={{...inp,resize:"vertical"}} placeholder="어떤 사고 과정에서 어디가 틀렸는지"/>
      </div>

      <div style={{marginBottom:"1.2rem"}}>
        <Lbl>다음에 어떻게 할 건가</Lbl>
        <textarea value={fix} onChange={e=>setFix(e.target.value)} rows={2}
          style={{...inp,resize:"vertical"}} placeholder="구체적 행동으로"/>
      </div>

      <Btn full onClick={()=>{
        if(!cause.trim()&&!problem.trim()&&!photo&&!answerText.trim())return;
        onSave({
          id:editData?.id||Date.now(),date,subject,code,problem,cause,fix,photo,answerText,
          failCount:editData?.failCount||0,
          attemptCount:editData?.attemptCount||0,
          solved:editData?.solved||false,
        });
        onClose();
      }}>저장</Btn>

      {editData&&onDelete&&(
        <button onClick={()=>{
          if(confirm("이 오답을 삭제할까? 되돌릴 수 없어.")){
            onDelete(editData.id);
            onClose();
          }
        }} style={{
          width:"100%",marginTop:8,padding:"0.6rem",borderRadius:9,
          border:"1px solid #ef444440",background:"#ef444412",color:"#ef4444",
          fontSize:"0.8rem",fontWeight:700,cursor:"pointer"
        }}>🗑️ 이 오답 삭제</button>
      )}
    </Modal>
  );
}

// ── 오답 폴더 ──────────────────────────────────────────────────────────────────
function WrongFolder({wrongs,onDelete,onEdit,folderNames,onRenameFolder,onPractice,onPracticeGroup,onUpdateCounts}) {
  const [openSubs,setOpenSubs]=useState({});
  const [openCodes,setOpenCodes]=useState({});
  const [viewMode,setViewMode]=useState("folder");
  const [fSub,setFSub]=useState("전체");
  const [fCode,setFCode]=useState("전체");
  const [editingFolder,setEditingFolder]=useState(null);
  const [editingName,setEditingName]=useState("");

  const bySubject={};
  for(const e of wrongs){if(!bySubject[e.subject])bySubject[e.subject]=[];bySubject[e.subject].push(e);}
  const byCode2={};
  for(const e of wrongs)byCode2[e.code]=(byCode2[e.code]||0)+1;

  function getName(key){return folderNames[key]||key;}
  function startRename(e,key,cur){e.stopPropagation();setEditingFolder(key);setEditingName(cur);}
  function commitRename(){if(editingFolder&&editingName.trim())onRenameFolder(editingFolder,editingName.trim());setEditingFolder(null);}

  const filtered=wrongs.filter(e=>(fSub==="전체"||e.subject===fSub)&&(fCode==="전체"||e.code===fCode));

  return (
    <div>
      {/* 코드 분포 */}
      <div style={{display:"flex",gap:5,flexWrap:"wrap",marginBottom:"1rem"}}>
        {Object.entries(byCode2).sort((a,b)=>b[1]-a[1]).map(([k,v])=>{
          const c=ALL_ERROR_CODES[k]||{color:"#806D5C"};
          return <div key={k} style={{background:`${c.color}15`,border:`1px solid ${c.color}30`,borderRadius:7,padding:"0.28rem 0.6rem",display:"flex",alignItems:"center",gap:5}}>
            <Tag code={k}/><span style={{color:"#604B39",fontSize:"0.78rem",fontFamily:"'JetBrains Mono',monospace",fontWeight:700}}>{v}</span>
          </div>;
        })}
        {wrongs.length===0&&<span style={{color:"#8D7966",fontSize:"0.82rem"}}>아직 오답 없음</span>}
      </div>

      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:"1rem",flexWrap:"wrap",gap:8}}>
        <div style={{display:"flex",gap:3,background:"#FFFCF7",border:"1px solid #E3D6C6",borderRadius:8,padding:3}}>
          {[["folder","폴더"],["list","목록"]].map(([v,l])=>(
            <button key={v} onClick={()=>setViewMode(v)} style={{padding:"0.32rem 0.75rem",borderRadius:5,border:"none",cursor:"pointer",
              background:viewMode===v?"#A17C59":"transparent",color:viewMode===v?"white":"#826D58",
              fontSize:"0.76rem",fontWeight:700}}>{l}</button>
          ))}
        </div>
        <span style={{color:"#826D58",fontSize:"0.75rem"}}>총 {wrongs.length}개</span>
      </div>

      {viewMode==="folder"&&(
        <div>
          {Object.entries(bySubject).sort((a,b)=>b[1].length-a[1].length).map(([sub,subEntries])=>{
            const c=SUBJECT_COLORS[sub];
            const subOpen=openSubs[sub];
            const byCode={};
            for(const e of subEntries){if(!byCode[e.code])byCode[e.code]=[];byCode[e.code].push(e);}
            return (
              <div key={sub} style={{marginBottom:6}}>
                <div style={{background:"#FFFCF7",border:`1px solid ${c?.bg}30`,borderRadius:12,overflow:"hidden"}}>
                  <div onClick={()=>setOpenSubs(s=>({...s,[sub]:!s[sub]}))} style={{padding:"0.85rem 1.1rem",cursor:"pointer",display:"flex",justifyContent:"space-between",alignItems:"center"}}>
                    <div style={{display:"flex",alignItems:"center",gap:10}}>
                      <span>{subOpen?"📂":"📁"}</span>
                      {editingFolder===sub
                        ?<input autoFocus value={editingName} onChange={e=>setEditingName(e.target.value)}
                            onBlur={commitRename} onKeyDown={e=>{if(e.key==="Enter")commitRename();e.stopPropagation();}}
                            onClick={e=>e.stopPropagation()} style={{...inp,width:140,padding:"0.22rem 0.5rem",fontSize:"0.82rem"}}/>
                        :<span style={{color:"#604B39",fontWeight:800,fontSize:"0.9rem"}}>{getName(sub)}</span>
                      }
                      <span style={{background:`${c?.bg}20`,color:c?.text,fontSize:"0.7rem",padding:"0.1rem 0.45rem",borderRadius:99,fontFamily:"'JetBrains Mono',monospace",fontWeight:700}}>{subEntries.length}</span>
                    </div>
                    <div style={{display:"flex",gap:8,alignItems:"center"}}>
                      <button onClick={e=>startRename(e,sub,getName(sub))} style={{background:"none",border:"none",color:"#826D58",cursor:"pointer",fontSize:"0.68rem"}}>수정</button>
                      <span style={{color:"#8D7966",fontSize:"0.75rem"}}>{subOpen?"▲":"▼"}</span>
                    </div>
                  </div>
                  {subOpen&&(
                    <div style={{padding:"0 0.8rem 0.8rem",borderTop:`1px solid ${c?.bg}20`}}>
                      {Object.entries(byCode).sort((a,b)=>b[1].length-a[1].length).map(([code,codeEntries])=>{
                        const codeKey=sub+"/"+code;
                        const codeOpen=openCodes[codeKey];
                        const cc=ALL_ERROR_CODES[code]||{color:"#806D5C",desc:code};
                        return (
                          <div key={code} style={{marginTop:6,background:"#0d0f18",border:`1px solid ${cc.color}20`,borderRadius:10,overflow:"hidden"}}>
                            <div onClick={()=>setOpenCodes(s=>({...s,[codeKey]:!s[codeKey]}))} style={{padding:"0.6rem 0.85rem",cursor:"pointer",display:"flex",justifyContent:"space-between",alignItems:"center"}}>
                              <div style={{display:"flex",alignItems:"center",gap:8}}>
                                <span style={{fontSize:"0.8rem"}}>{codeOpen?"📂":"📁"}</span>
                                {editingFolder===codeKey
                                  ?<input autoFocus value={editingName} onChange={e=>setEditingName(e.target.value)}
                                      onBlur={commitRename} onKeyDown={e=>{if(e.key==="Enter")commitRename();e.stopPropagation();}}
                                      onClick={e=>e.stopPropagation()} style={{...inp,width:160,padding:"0.2rem 0.5rem",fontSize:"0.78rem"}}/>
                                  :<span style={{color:"#604B39",fontWeight:700,fontSize:"0.8rem"}}>{getName(codeKey)}</span>
                                }
                                <Tag code={code}/>
                                <span style={{color:"#826D58",fontSize:"0.68rem",fontFamily:"'JetBrains Mono',monospace"}}>{codeEntries.length}개</span>
                              </div>
                              <div style={{display:"flex",gap:6,alignItems:"center"}}>
                                {onPracticeGroup&&codeEntries.some(x=>x.photo&&!x.solved)&&(
                                  <button onClick={ev=>{ev.stopPropagation();onPracticeGroup(codeEntries.filter(x=>x.photo&&!x.solved));}}
                                    style={{background:"#A17C5920",border:"1px solid #A17C5940",borderRadius:6,color:"#AD8A69",cursor:"pointer",fontSize:"0.65rem",padding:"0.15rem 0.5rem",fontWeight:700}}>
                                    ✏️ 연속풀기 ({codeEntries.filter(x=>x.photo&&!x.solved).length})
                                  </button>
                                )}
                                {onPracticeGroup&&codeEntries.some(x=>x.photo)&&!codeEntries.some(x=>x.photo&&!x.solved)&&(
                                  <span style={{color:"#22c55e",fontSize:"0.62rem"}}>✅ 전부 맞음</span>
                                )}
                                <button onClick={e=>startRename(e,codeKey,getName(codeKey))} style={{background:"none",border:"none",color:"#826D58",cursor:"pointer",fontSize:"0.65rem"}}>수정</button>
                                <span style={{color:"#8D7966",fontSize:"0.7rem"}}>{codeOpen?"▲":"▼"}</span>
                              </div>
                            </div>
                            {codeOpen&&(
                              <div style={{padding:"0 0.65rem 0.65rem",borderTop:`1px solid ${cc.color}15`}}>
                                {[...codeEntries].reverse().map(e=><WrongCard key={e.id} e={e} onDelete={onDelete} onEdit={onEdit} onPractice={onPractice} onUpdateCounts={onUpdateCounts}/>)}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {viewMode==="list"&&(
        <div>
          <div style={{display:"flex",gap:8,marginBottom:"1rem",flexWrap:"wrap"}}>
            <select value={fSub} onChange={e=>setFSub(e.target.value)} style={{...inp,width:"auto"}}>
              <option>전체</option>{SUBJECTS.map(s=><option key={s}>{s}</option>)}
            </select>
            <select value={fCode} onChange={e=>setFCode(e.target.value)} style={{...inp,width:"auto"}}>
              <option>전체</option>{[...new Set([...Object.keys(ERROR_CODES),...wrongs.map(w=>w.code).filter(Boolean)])].map(k=><option key={k}>{k}</option>)}
            </select>
            <span style={{color:"#826D58",fontSize:"0.78rem",alignSelf:"center"}}>{filtered.length}개</span>
          </div>
          {[...filtered].reverse().map(e=><WrongCard key={e.id} e={e} onDelete={onDelete} onEdit={onEdit} onPractice={onPractice} onUpdateCounts={onUpdateCounts}/>)}
        </div>
      )}
    </div>
  );
}

function WrongCard({e,onDelete,onEdit,onPractice,onUpdateCounts}) {
  const [open,setOpen]=useState(false);
  const [editingCounts,setEditingCounts]=useState(false);
  const [failInput,setFailInput]=useState(e.failCount||0);
  const [solvedInput,setSolvedInput]=useState(!!e.solved);
  const c=SUBJECT_COLORS[e.subject];

  function saveCounts(){
    onUpdateCounts(e.id, { failCount: Math.max(0, parseInt(failInput)||0), solved: solvedInput });
    setEditingCounts(false);
  }

  return (
    <div style={{background:"#0d0f18",border:"1px solid #E3D6C6",borderRadius:9,marginBottom:5,overflow:"hidden"}}>
      <div onClick={()=>setOpen(o=>!o)} style={{padding:"0.65rem 0.9rem",cursor:"pointer",display:"flex",justifyContent:"space-between",alignItems:"center"}}>
        <div style={{display:"flex",alignItems:"center",gap:7,flexWrap:"wrap"}}>
          <span style={{color:c?.text||"#8A6649",fontSize:"0.75rem",fontWeight:800}}>{e.subject}</span>
          <Tag code={e.code}/>
          {e.photo&&<span style={{fontSize:"0.7rem"}}>📷</span>}
          {e.solved&&<span style={{color:"#22c55e",fontSize:"0.68rem",fontWeight:700,background:"#22c55e18",padding:"0.05rem 0.4rem",borderRadius:99}}>✅ 맞음</span>}
          {e.failCount>0&&<span style={{color:"#ef4444",fontSize:"0.68rem",fontFamily:"'JetBrains Mono',monospace",fontWeight:700}}>❌×{e.failCount}</span>}
          <span style={{color:"#806D5C",fontSize:"0.75rem"}}>{e.problem||e.cause.slice(0,25)+(e.cause.length>25?"...":"")}</span>
        </div>
        <div style={{display:"flex",alignItems:"center",gap:6,flexShrink:0}}>
          <span style={{color:"#8D7966",fontSize:"0.65rem",fontFamily:"'JetBrains Mono',monospace"}}>{e.date}</span>
          {e.photo&&onPractice&&<button onClick={ev=>{ev.stopPropagation();onPractice(e);}} style={{background:"#A17C5920",border:"1px solid #A17C5940",borderRadius:6,color:"#AD8A69",cursor:"pointer",fontSize:"0.68rem",padding:"0.15rem 0.5rem",fontWeight:700}}>✏️ 풀기</button>}
          <button onClick={ev=>{ev.stopPropagation();onEdit(e);}} style={{background:"none",border:"none",color:"#A17C59",cursor:"pointer",fontSize:"0.7rem"}}>수정</button>
          <button onClick={ev=>{ev.stopPropagation();onDelete(e.id);}} style={{background:"none",border:"none",color:"#8D7966",cursor:"pointer",fontSize:"0.82rem"}}>×</button>
          <span style={{color:"#8D7966",fontSize:"0.7rem"}}>{open?"▲":"▼"}</span>
        </div>
      </div>
      {open&&(
        <div style={{padding:"0 0.9rem 0.85rem",borderTop:"1px solid #E9DFD2"}}>
          {e.cause&&<div style={{color:"#806D5C",fontSize:"0.8rem",lineHeight:1.75,marginTop:8}}>{e.cause}</div>}
          {e.fix&&<div style={{color:"#10b981",fontSize:"0.76rem",marginTop:5}}>→ {e.fix}</div>}
          {e.answerText&&<div style={{color:"#A17C59",fontSize:"0.76rem",marginTop:5}}>정답: {e.answerText}</div>}
          {e.photo&&<img src={e.photo} alt="오답" style={{marginTop:8,maxWidth:"100%",maxHeight:220,borderRadius:8,border:"1px solid #E3D6C6",objectFit:"contain",display:"block"}}/>}

          {/* 풀이 기록 수정 */}
          {onUpdateCounts && (
            <div style={{marginTop:10,paddingTop:8,borderTop:"1px solid #E9DFD2"}}>
              {!editingCounts ? (
                <button onClick={()=>{setFailInput(e.failCount||0);setSolvedInput(!!e.solved);setEditingCounts(true);}} style={{
                  background:"none",border:"1px solid #D5C4B0",borderRadius:7,color:"#806D5C",cursor:"pointer",
                  fontSize:"0.7rem",padding:"0.25rem 0.6rem"
                }}>풀이 기록 수정 (틀림 {e.failCount||0}회{e.solved?" · 맞음":""})</button>
              ) : (
                <div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}>
                  <label style={{display:"flex",alignItems:"center",gap:5,fontSize:"0.75rem",color:"#806D5C"}}>
                    틀린 횟수
                    <input type="number" min={0} value={failInput} onChange={ev=>setFailInput(ev.target.value)}
                      style={{width:52,background:"#F7F1E8",border:"1px solid #D5C4B0",borderRadius:6,color:"#604B39",padding:"0.2rem 0.4rem",fontSize:"0.78rem"}}/>
                  </label>
                  <label style={{display:"flex",alignItems:"center",gap:5,fontSize:"0.75rem",color:"#806D5C",cursor:"pointer"}}>
                    <input type="checkbox" checked={solvedInput} onChange={ev=>setSolvedInput(ev.target.checked)}/>
                    맞음 표시
                  </label>
                  <button onClick={saveCounts} style={{background:"#22c55e18",border:"1px solid #22c55e40",borderRadius:6,color:"#22c55e",cursor:"pointer",fontSize:"0.72rem",padding:"0.2rem 0.6rem",fontWeight:700}}>저장</button>
                  <button onClick={()=>setEditingCounts(false)} style={{background:"none",border:"none",color:"#826D58",cursor:"pointer",fontSize:"0.72rem"}}>취소</button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}


// ── 문제풀이 모드 (사진 + 필기 + 답 가리기) ────────────────────────────────────
function DrawingCanvas({bgImage, height=380}) {
  const canvasRef = useRef(null);
  const containerRef = useRef(null);
  const [drawing,setDrawing]=useState(false);
  const [color,setColor]=useState("#ef4444");
  const [lineWidth,setLineWidth]=useState(3);
  const [tool,setTool]=useState("pen"); // pen | eraser
  const lastPos = useRef(null);

  // 캔버스는 완전히 투명한 필기 레이어. 배경 이미지는 별도 <img>로 그 아래 깔림.
  useEffect(()=>{
    const canvas=canvasRef.current;
    if(!canvas)return;
    const ctx=canvas.getContext("2d");
    // 실제 픽셀 해상도를 표시 크기에 맞춤 (레티나 대응 생략, 640 고정폭 사용)
    ctx.clearRect(0,0,canvas.width,canvas.height);
  },[bgImage]);

  function getPos(e){
    const canvas=canvasRef.current;
    const rect=canvas.getBoundingClientRect();
    const clientX = e.touches? e.touches[0].clientX : e.clientX;
    const clientY = e.touches? e.touches[0].clientY : e.clientY;
    return { x:(clientX-rect.left)*(canvas.width/rect.width), y:(clientY-rect.top)*(canvas.height/rect.height) };
  }

  function start(e){
    e.preventDefault();
    setDrawing(true);
    lastPos.current=getPos(e);
  }
  function move(e){
    if(!drawing)return;
    e.preventDefault();
    const canvas=canvasRef.current;
    const ctx=canvas.getContext("2d");
    const pos=getPos(e);
    // 지우개도 destination-out을 쓰되, 캔버스 자체가 투명 필기 레이어라
    // 배경 이미지는 절대 지워지지 않음 (별도 <img> 레이어이므로)
    ctx.globalCompositeOperation = tool==="eraser" ? "destination-out" : "source-over";
    ctx.strokeStyle=color;
    ctx.lineWidth=tool==="eraser"?24:lineWidth;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    ctx.beginPath();
    ctx.moveTo(lastPos.current.x,lastPos.current.y);
    ctx.lineTo(pos.x,pos.y);
    ctx.stroke();
    lastPos.current=pos;
  }
  function end(){ setDrawing(false); lastPos.current=null; }

  function clearDrawing(){
    // 필기 레이어만 지움. 배경 이미지는 별도 레이어라 영향 없음.
    const canvas=canvasRef.current;
    const ctx=canvas.getContext("2d");
    ctx.clearRect(0,0,canvas.width,canvas.height);
  }

  const PEN_COLORS=["#ef4444","#3b82f6","#22c55e","#000000","#f59e0b"];

  return (
    <div>
      {/* 도구 */}
      <div style={{display:"flex",gap:6,marginBottom:8,flexWrap:"wrap",alignItems:"center"}}>
        <div style={{display:"flex",gap:4}}>
          {PEN_COLORS.map(cl=>(
            <button key={cl} onClick={()=>{setColor(cl);setTool("pen");}} style={{
              width:24,height:24,borderRadius:"50%",background:cl,cursor:"pointer",
              border:tool==="pen"&&color===cl?"2px solid white":"2px solid transparent",
              boxShadow:tool==="pen"&&color===cl?`0 0 0 2px ${cl}`:undefined
            }}/>
          ))}
        </div>
        <button onClick={()=>setTool("eraser")} style={{
          padding:"0.3rem 0.7rem",borderRadius:7,cursor:"pointer",
          border:tool==="eraser"?"1px solid #f59e0b":"1px solid #D5C4B0",
          background:tool==="eraser"?"#f59e0b20":"#F7F1E8",
          color:tool==="eraser"?"#f59e0b":"#806D5C",
          fontSize:"0.72rem",fontWeight:700
        }}>지우개 (필기만 지움)</button>
        <div style={{display:"flex",gap:3,alignItems:"center"}}>
          {[2,4,7].map(w=>(
            <button key={w} onClick={()=>{setLineWidth(w);setTool("pen");}} style={{
              width:26,height:26,borderRadius:6,cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",
              border:lineWidth===w?"1px solid #A17C59":"1px solid #D5C4B0",background:lineWidth===w?"#A17C5920":"#F7F1E8"
            }}><div style={{width:w+2,height:w+2,borderRadius:"50%",background:"#806D5C"}}/></button>
          ))}
        </div>
        <button onClick={clearDrawing} style={{marginLeft:"auto",padding:"0.3rem 0.7rem",borderRadius:7,border:"1px solid #D5C4B0",background:"#F7F1E8",color:"#806D5C",fontSize:"0.72rem",cursor:"pointer"}}>필기 전체 지우기</button>
      </div>

      {/* 배경 이미지 + 필기 캔버스를 겹친 컨테이너 */}
      <div ref={containerRef} style={{
        position:"relative", width:"100%", height, borderRadius:10, overflow:"hidden",
        background:"#0d0f18", border:"1px solid #E3D6C6"
      }}>
        {bgImage && (
          <img src={bgImage} alt="문제" draggable={false} style={{
            position:"absolute", inset:0, width:"100%", height:"100%",
            objectFit:"contain", pointerEvents:"none", userSelect:"none"
          }}/>
        )}
        <canvas ref={canvasRef} width={640} height={height}
          onMouseDown={start} onMouseMove={move} onMouseUp={end} onMouseLeave={end}
          onTouchStart={start} onTouchMove={move} onTouchEnd={end}
          style={{
            position:"absolute", inset:0, width:"100%", height:"100%",
            touchAction:"none", cursor:"crosshair", display:"block", background:"transparent"
          }}/>
      </div>
    </div>
  );
}

function PracticeMode({queue, onExit, onResult}) {
  const [idx,setIdx]=useState(0);
  const [showAnswer,setShowAnswer]=useState(false);
  const [canvasKey,setCanvasKey]=useState(0);
  const current=queue[idx];
  const isLast=idx>=queue.length-1;
  function mark(score){
    if(!current) return;
    onResult(current,score);
    if(isLast) onExit();
    else {setIdx(i=>i+1);setShowAnswer(false);setCanvasKey(k=>k+1);}
  }
  if(!current) return null;
  const c=SUBJECT_COLORS[current.subject];

  return (
    <div style={{position:"fixed",inset:0,background:"#050609",zIndex:998,overflowY:"auto"}}>
      {/* 상단 바 */}
      <div style={{position:"sticky",top:0,background:"rgba(5,6,9,0.97)",backdropFilter:"blur(12px)",
        borderBottom:"1px solid #E9DFD2",padding:"0.85rem 1.2rem",display:"flex",justifyContent:"space-between",alignItems:"center",zIndex:10}}>
        <div style={{display:"flex",alignItems:"center",gap:10}}>
          <button onClick={onExit} style={{background:"none",border:"none",color:"#806D5C",cursor:"pointer",fontSize:"1.1rem"}}>←</button>
          <span style={{color:c?.text||"#8A6649",fontWeight:800,fontSize:"0.9rem"}}>{current.subject}</span>
          <Tag code={current.code}/>
        </div>
        <span style={{color:"#AD8A69",fontSize:"0.75rem"}}>{idx+1} / {queue.length}</span>
      </div>

      <div style={{maxWidth:720,margin:"0 auto",padding:"1.2rem"}}>
        {current.problem&&<div style={{color:"#806D5C",fontSize:"0.85rem",marginBottom:10}}>{current.problem}</div>}

        {/* 문제 사진 + 필기 캔버스 */}
        <div style={{marginBottom:"1rem"}}>
          <div style={{color:"#826D58",fontSize:"0.7rem",textTransform:"uppercase",letterSpacing:"0.06em",marginBottom:6}}>문제 (여기에 직접 풀어봐)</div>
          <DrawingCanvas key={canvasKey} bgImage={current.photo} height={420}/>
        </div>

        {/* 답 보기 버튼 / 답 표시 */}
        {!showAnswer ? (
          <Btn full color="#f59e0b" onClick={()=>setShowAnswer(true)}>👁️ 답 보기</Btn>
        ) : (
          <div style={{marginBottom:"1rem"}}>
            <div style={{color:"#22c55e",fontSize:"0.7rem",textTransform:"uppercase",letterSpacing:"0.06em",marginBottom:6}}>정답</div>
            {current.answerText ? (
              <div style={{background:"#FFFCF7",border:"1px solid #22c55e30",borderRadius:10,padding:"1rem",color:"#604B39",fontSize:"1rem",fontWeight:700}}>
                {current.answerText}
              </div>
            ) : (
              <div style={{background:"#FFFCF7",border:"1px solid #E3D6C6",borderRadius:10,padding:"1rem",color:"#826D58",fontSize:"0.82rem"}}>
                등록된 정답이 없어. 오답 수정에서 추가할 수 있어.
              </div>
            )}
            {current.cause&&<div style={{marginTop:8,padding:"0.7rem 0.9rem",background:"#FFFCF7",border:"1px solid #E3D6C6",borderRadius:9,color:"#806D5C",fontSize:"0.78rem",lineHeight:1.6}}>
              <span style={{color:"#806D5C"}}>이전 틀린 이유: </span>{current.cause}
            </div>}
          </div>
        )}

        {/* 5점 평가 */}
        {showAnswer && (
          <div style={{marginTop:"1rem"}}>
            <div style={{color:"#806D5C",fontSize:"0.8rem",marginBottom:10}}>이번 풀이를 5점 만점으로 평가</div>
            <div style={{display:"flex",gap:7}}>
              {[1,2,3,4,5].map(score=>(
                <button key={score} onClick={()=>mark(score)} style={{flex:1,padding:"0.85rem 0",borderRadius:10,border:"1px solid #A17C5960",background:"#A17C5920",color:"#795B42",fontWeight:800,fontSize:"1rem",cursor:"pointer"}}>{score}점</button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ── 기간별 리포트 내보내기 ──────────────────────────────────────────────────────
function buildReportText(data, period) {
  const now = new Date();
  const cutoff = new Date();
  const pLabel = {day:"1일", week:"1주", month:"1개월", quarter:"3개월"}[period];
  if(period==="day") cutoff.setDate(now.getDate()-1);
  else if(period==="week") cutoff.setDate(now.getDate()-7);
  else if(period==="month") cutoff.setMonth(now.getMonth()-1);
  else cutoff.setMonth(now.getMonth()-3);

  // 타임테이블 집계
  const subMinsTotal={};
  let totalMins=0;
  const dailyMins={};
  for(const [dateStr,slots] of Object.entries(data.timetable||{})){
    if(new Date(dateStr)<cutoff) continue;
    const sm=calcSubjectMinutes(slots,data);
    const dayTotal=calcMinutes(slots,data);
    if(dayTotal>0) dailyMins[dateStr]=dayTotal;
    for(const [s,m] of Object.entries(sm)){subMinsTotal[s]=(subMinsTotal[s]||0)+m;totalMins+=m;}
  }

  // 오답 집계
  const wrongs=(data.wrongs||[]).filter(w=>new Date(w.date)>=cutoff);
  const byCode={}, bySubject={}, byCodeSubject={};
  for(const w of wrongs){
    byCode[w.code]=(byCode[w.code]||0)+1;
    bySubject[w.subject]=(bySubject[w.subject]||0)+1;
    const k=w.subject+"/"+w.code;
    byCodeSubject[k]=(byCodeSubject[k]||0)+1;
  }

  // 계획 집계 — 원본 삭제는 tombstone으로 동기화하고, 삭제 이유는 date=0000-00-00인 별도 로그 item으로 보존
  const allPlanRecords=recordedPlans(data);
  const deletedPlans=allPlanRecords.filter(p=>p.status==="deletedLog"&&(Number(p.deletedAt)||0)>=cutoff.getTime());
  const plans=allPlanRecords.filter(p=>p.status!=="deletedLog"&&new Date(p.date)>=cutoff);
  const planDone=plans.filter(p=>p.status==="done").length;
  const planFailed=plans.filter(p=>p.status==="failed").length;
  const planTodo=plans.filter(p=>p.status==="todo").length;
  // 이월(실패 반복)로 같은 계획이 여러 항목으로 쪼개져도 중복 없이 세기 (과거 데이터도 소급 적용)
  const uniqueRootIds = new Set(plans.map(resolvePlanRoot));
  const uniquePlanCount = uniqueRootIds.size;

  const lines=[];
  lines.push(`=== STUDY_OS 리포트 : 최근 ${pLabel} ===`);
  lines.push(`생성일: ${todayStr()}`);
  lines.push("");
  lines.push(`[학습 시간]`);
  lines.push(`총 공부시간: ${Math.floor(totalMins/60)}시간 ${totalMins%60}분`);
  lines.push(`기록된 날짜 수: ${Object.keys(dailyMins).length}일`);
  if(Object.keys(dailyMins).length>0){
    const avgDay=totalMins/Object.keys(dailyMins).length;
    lines.push(`일 평균: ${Math.floor(avgDay/60)}시간 ${Math.round(avgDay%60)}분`);
  }
  lines.push("");
  lines.push(`[과목별 시간]`);
  if(Object.keys(subMinsTotal).length===0) lines.push("기록 없음");
  else Object.entries(subMinsTotal).sort((a,b)=>b[1]-a[1]).forEach(([s,m])=>{
    lines.push(`- ${s}: ${Math.floor(m/60)}시간 ${m%60}분 (${((m/totalMins)*100).toFixed(0)}%)`);
  });
  lines.push("");
  lines.push(`[오답 현황] 총 ${wrongs.length}개`);
  lines.push(`오답 코드별:`);
  if(Object.keys(byCode).length===0) lines.push("- 없음");
  else Object.entries(byCode).sort((a,b)=>b[1]-a[1]).forEach(([k,v])=>{
    const desc=ALL_ERROR_CODES[k]?.desc||"";
    lines.push(`- ${k} (${desc}): ${v}개 (${((v/wrongs.length)*100).toFixed(0)}%)`);
  });
  lines.push("");
  lines.push(`과목별 오답:`);
  if(Object.keys(bySubject).length===0) lines.push("- 없음");
  else Object.entries(bySubject).sort((a,b)=>b[1]-a[1]).forEach(([k,v])=>{
    lines.push(`- ${k}: ${v}개`);
  });
  lines.push("");
  lines.push(`과목x코드 조합 (가장 많이 틀린 유형):`);
  const topCombos=Object.entries(byCodeSubject).sort((a,b)=>b[1]-a[1]).slice(0,5);
  if(topCombos.length===0) lines.push("- 없음");
  else topCombos.forEach(([k,v])=>lines.push(`- ${k}: ${v}개`));
  lines.push("");
  lines.push(`[오답 상세 목록]`);
  if(wrongs.length===0) lines.push("- 없음");
  else wrongs.slice().reverse().forEach(w=>{
    lines.push(`- [${w.date}] ${w.subject}/${w.code}${w.problem?" ("+w.problem+")":""}${w.cause?" : "+w.cause:""}${w.answerText?" [정답: "+w.answerText+"]":""}${w.fix?" → "+w.fix:""}${w.failCount?` [누적틀림 ${w.failCount}회]`:""}`);
  });
  lines.push("");
  lines.push(`[계획 수행 현황]`);
  lines.push(`고유 계획: ${uniquePlanCount}개 (이월 포함 총 시도 ${plans.length}회) | 완료: ${planDone}개 | 실패: ${planFailed}개 | 예정: ${planTodo}개 | 삭제: ${deletedPlans.length}개`);
  if(uniquePlanCount>0) lines.push(`달성률: ${Math.round((planDone/uniquePlanCount)*100)}% (고유 계획 기준)`);
  const ratedPlans=plans.filter(p=>Number(p.planRating)>=1&&Number(p.planRating)<=5);
  if(ratedPlans.length){
    lines.push(`목표 별점: 평가 ${ratedPlans.length}개 · 평균 ${(ratedPlans.reduce((n,p)=>n+Number(p.planRating),0)/ratedPlans.length).toFixed(2)}/5`);
    ratedPlans.forEach(p=>lines.push(`  - [${p.date}|${p.subject}] ${p.planRating}/5 · ${p.content.slice(0,35)}`));
  }

  // 실패는 같은 날 여러 계획이 같은 원인으로 무너지는 경우가 많으므로 "발생 일수" 중심으로 분석
  const failedPlans = plans.filter(p=>p.status==="failed");
  if(failedPlans.length>0){
    lines.push("");
    const failedDays=new Set(failedPlans.map(p=>p.date));
    lines.push(`[실패 원인 분석] 실패 계획 ${failedPlans.length}개 · 실패 발생 ${failedDays.size}일`);
    const byReason={};
    failedPlans.forEach(p=>{const r=p.failReason||"미분류";if(!byReason[r])byReason[r]=[];byReason[r].push(p);});
    Object.entries(byReason).sort((a,b)=>new Set(b[1].map(p=>p.date)).size-new Set(a[1].map(p=>p.date)).size||b[1].length-a[1].length).forEach(([code,list])=>{
      const label=FAIL_REASONS[code]?.label||code;
      const dayCount=new Set(list.map(p=>p.date)).size;
      lines.push(`${label}: ${dayCount}일 · ${list.length}개 계획`);
      [...new Set(list.map(p=>p.date))].slice(0,7).forEach(d=>lines.push(`  - ${d}: ${list.filter(p=>p.date===d).length}개`));
    });
  }
  if(deletedPlans.length>0){
    lines.push("");
    lines.push(`[계획 삭제 이유] 총 ${deletedPlans.length}개`);
    const byDeleteReason={};
    deletedPlans.forEach(p=>{const r=p.deleteReason||"미분류";if(!byDeleteReason[r])byDeleteReason[r]=[];byDeleteReason[r].push(p);});
    Object.entries(byDeleteReason).sort((a,b)=>b[1].length-a[1].length).forEach(([code,list])=>{
      const label=DELETE_REASONS[code]?.label||code;
      lines.push(`${label}: ${list.length}개 (${Math.round((list.length/deletedPlans.length)*100)}%)`);
      list.slice(0,5).forEach(p=>lines.push(`  - [${p.originalDate||"?"}|${p.subject}] ${p.content.slice(0,30)}`));
    });
  }

  const trackedPlans = plans.filter(p=>p.totalMinutes>0);
  if(trackedPlans.length>0){
    const totalTrackedMin = trackedPlans.reduce((a,p)=>a+p.totalMinutes,0);
    lines.push(`목표별 공부 기록 총합: ${Math.floor(totalTrackedMin/60)}시간 ${totalTrackedMin%60}분 (${trackedPlans.length}개 계획)`);
    [...trackedPlans].sort((a,b)=>b.totalMinutes-a.totalMinutes).forEach(p=>{
      lines.push(`- [${p.subject}] ${p.content.slice(0,40)}: ${Math.floor(p.totalMinutes/60)}h ${p.totalMinutes%60}m`);
      (p.sessions||[]).forEach(s=>{
        const start=new Date(s.startedAt);
        const end=new Date(s.endedAt||s.startedAt+s.minutes*60000);
        const fmt=t=>`${String(t.getHours()).padStart(2,"0")}:${String(t.getMinutes()).padStart(2,"0")}`;
        lines.push(`    · ${s.date} ${fmt(start)}~${fmt(end)} (${s.minutes}분)`);
      });
    });
  }

  // 주간/월간 목표 (목표 탭)
  const goalItems = (data.goalItems||[]).filter(g=>{
    // scopeKey가 주(YYYY-Www) 또는 월(YYYY-MM) 문자열이라 날짜 파싱 후 cutoff 비교
    const approxDate = g.scope==="month" ? `${g.scopeKey}-01` : g.scopeKey.split("-W")[0]+"-01-01";
    return new Date(approxDate) >= new Date(cutoff.getFullYear(), cutoff.getMonth()-2, 1); // 목표는 넉넉하게 최근 것 포함
  });
  const weekGoalItems = goalItems.filter(g=>g.scope==="week");
  const monthGoalItems = goalItems.filter(g=>g.scope==="month");
  lines.push("");
  lines.push(`[월간 목표] 총 ${monthGoalItems.length}개`);
  if(monthGoalItems.length===0) lines.push("- 없음");
  else {
    const byMonth={};
    monthGoalItems.forEach(g=>{ if(!byMonth[g.scopeKey]) byMonth[g.scopeKey]=[]; byMonth[g.scopeKey].push(g); });
    Object.entries(byMonth).sort((a,b)=>a[0].localeCompare(b[0])).forEach(([mk,list])=>{
      lines.push(`${mk}:`);
      list.forEach(g=>{
        lines.push(`  - [${g.subject}] ${g.content}${g.status==="done"?" ✅완료":""}${g.note?" · "+g.note:""}`);
      });
    });
  }
  lines.push("");
  lines.push(`[주간 목표] 총 ${weekGoalItems.length}개`);
  if(weekGoalItems.length===0) lines.push("- 없음");
  else {
    const byWeekG={};
    weekGoalItems.forEach(g=>{ if(!byWeekG[g.scopeKey]) byWeekG[g.scopeKey]=[]; byWeekG[g.scopeKey].push(g); });
    Object.entries(byWeekG).sort((a,b)=>a[0].localeCompare(b[0])).forEach(([wk,list])=>{
      lines.push(`${wk}:`);
      list.forEach(g=>{
        lines.push(`  - [${g.subject}] ${g.content}${g.status==="done"?" ✅완료":""}${g.note?" · "+g.note:""}`);
      });
    });
  }

  // 날짜별 계획 메모 (타임테이블 옆 자유 메모)
  const dailyMemos = Object.entries(data.plans||{}).filter(([d])=>new Date(d)>=cutoff && new Date(d)<=now);
  lines.push("");
  lines.push(`[날짜별 계획 메모] ${dailyMemos.length}일`);
  if(dailyMemos.length===0) lines.push("- 없음");
  else dailyMemos.sort((a,b)=>a[0].localeCompare(b[0])).forEach(([d,memo])=>{
    if(memo && memo.trim()) lines.push(`- [${d}] ${memo}`);
  });

  const otherMemos=(data.plans2||[]).filter(p=>isOtherMemo(p)&&p.status!=="deletedLog"&&new Date(p.date)>=cutoff&&new Date(p.date)<=now);
  if(otherMemos.length){lines.push("", "[기타 메모]");otherMemos.forEach(p=>lines.push(`- [${p.date}] ${p.content}`));}

  // 밤 마무리 한줄
  const nightNotes = Object.entries(data.nightNotes||{}).filter(([d])=>new Date(d)>=cutoff && new Date(d)<=now);
  lines.push("");
  lines.push(`[밤 마무리 한줄] ${nightNotes.length}일`);
  if(nightNotes.length===0) lines.push("- 없음");
  else nightNotes.sort((a,b)=>a[0].localeCompare(b[0])).forEach(([d,note])=>{
    if(note && note.trim()) lines.push(`- [${d}] ${note}`);
  });

  const analogRecords=(data.analogRecords||[]).filter(r=>new Date(r.date)>=cutoff && new Date(r.date)<=now);
  lines.push("");
  lines.push(`[아날로그 기록 사진] 총 ${analogRecords.length}장`);
  if(analogRecords.length===0) lines.push("- 없음");
  else {
    const byDate={};
    analogRecords.forEach(r=>{ if(!byDate[r.date]) byDate[r.date]={poem:0,diary:0}; byDate[r.date][r.kind]=(byDate[r.date][r.kind]||0)+1; });
    Object.entries(byDate).sort((a,b)=>a[0].localeCompare(b[0])).forEach(([d,c])=>lines.push(`- [${d}] 공부 시작 시 ${c.poem||0}장 · 공부 일기 ${c.diary||0}장`));
    lines.push("※ 실제 사진은 ‘사진 포함 HTML 리포트’로 내보내면 함께 포함돼.");
  }

  lines.push("");
  lines.push(`=== 리포트 끝 ===`);

  return lines.join("\n");
}

function reportCutoff(period){
  const now=new Date(), cutoff=new Date();
  if(period==="day") cutoff.setDate(now.getDate()-1);
  else if(period==="week") cutoff.setDate(now.getDate()-7);
  else if(period==="month") cutoff.setMonth(now.getMonth()-1);
  else cutoff.setMonth(now.getMonth()-3);
  return {now,cutoff};
}
function escapeHtml(v=""){
  return String(v).replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
}
function exportReportHtml(data,period){
  const text=buildReportText(data,period);
  const {now,cutoff}=reportCutoff(period);
  const photos=(data.analogRecords||[]).filter(r=>r.photo&&new Date(r.date)>=cutoff&&new Date(r.date)<=now).sort((a,b)=>a.date.localeCompare(b.date)||(a.createdAt||0)-(b.createdAt||0));
  const photoHtml=photos.length?photos.map(r=>`<figure><img src="${r.photo}" alt="${r.kind==="poem"?"공부 시작 시":"공부 일기"}"><figcaption>${escapeHtml(r.date)} · ${r.kind==="poem"?"공부 시작 시":"공부 일기"}</figcaption></figure>`).join(""):"<p>해당 기간의 기록 사진이 없습니다.</p>";
  const html=`<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>STUDY_OS 리포트</title><style>body{font-family:system-ui,-apple-system,sans-serif;max-width:900px;margin:0 auto;padding:28px;color:#111;line-height:1.55}pre{white-space:pre-wrap;background:#f5f5f7;padding:18px;border-radius:12px;font-size:13px}h2{margin-top:34px}figure{margin:20px 0;page-break-inside:avoid}img{max-width:100%;max-height:900px;display:block;margin:auto;border:1px solid #ddd;border-radius:8px}figcaption{text-align:center;color:#666;margin-top:6px;font-size:13px}@media print{body{max-width:none;padding:0}pre{background:white;border:1px solid #ddd}}</style></head><body><h1>STUDY_OS 리포트</h1><pre>${escapeHtml(text)}</pre><h2>아날로그 기록 사진</h2>${photoHtml}</body></html>`;
  const blob=new Blob([html],{type:"text/html;charset=utf-8"});
  const url=URL.createObjectURL(blob); const a=document.createElement("a");
  a.href=url; a.download=`STUDY_OS_report_${todayStr()}.html`; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}

function ReportExport({data, onClose}) {
  const [period,setPeriod]=useState("week");
  const text = buildReportText(data, period);

  function copyText(){
    navigator.clipboard?.writeText(text).then(()=>{
      alert("복사됐어! Claude 채팅에 붙여넣기 해줘.");
    }).catch(()=>{
      alert("복사 실패. 아래 텍스트를 직접 선택해서 복사해줘.");
    });
  }

  return (
    <Modal title="📋 기간별 리포트 내보내기" onClose={onClose} wide>
      <div style={{display:"flex",gap:5,marginBottom:"1rem",flexWrap:"wrap"}}>
        {[["day","1일"],["week","1주"],["month","1개월"],["quarter","3개월"]].map(([v,l])=>(
          <button key={v} onClick={()=>setPeriod(v)} style={{
            padding:"0.4rem 0.9rem",borderRadius:8,border:"none",cursor:"pointer",
            background:period===v?"#A17C59":"#F7F1E8",
            color:period===v?"white":"#806D5C",
            fontSize:"0.8rem",fontWeight:700
          }}>{l}</button>
        ))}
      </div>
      <p style={{color:"#806D5C",fontSize:"0.78rem",marginBottom:"0.8rem",lineHeight:1.6}}>
        아래 텍스트를 복사해서 Claude 채팅에 붙여넣으면, 학습 그래프 분석과 자주 틀린 오류 유형을 짚어줄 수 있어.
      </p>
      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:7}}><Btn full onClick={copyText}>📋 텍스트 복사하기</Btn><Btn full outline onClick={()=>exportReportHtml(data,period)}>🖼 사진 포함 HTML</Btn></div>
      <textarea readOnly value={text} rows={16}
        style={{...inp,marginTop:"1rem",resize:"vertical",fontSize:"0.72rem",color:"#806D5C",fontFamily:"'JetBrains Mono',monospace",lineHeight:1.6}}
        onFocus={e=>e.target.select()}/>
    </Modal>
  );
}

// ── 백업 ──────────────────────────────────────────────────────────────────────
function BackupModal({data,onImport,onClose}) {
  const [tab,setTab]=useState("export");
  const [importText,setImportText]=useState("");
  const [msg,setMsg]=useState("");
  const [showText,setShowText]=useState(false);
  const jsonText=JSON.stringify(data);
  const snapshots = listSnapshots();
  const snapshotDates = Object.keys(snapshots).sort().reverse();

  function doExport(){
    try{const b=new Blob([jsonText],{type:"application/json"});const a=document.createElement("a");a.href=URL.createObjectURL(b);a.download=`studyos_${todayStr()}.json`;a.click();}catch(e){}
    setShowText(true);
  }
  function doImport(){
    try{const p=JSON.parse(importText);if(!p.wrongs&&!p.timetable){setMsg("형식 오류");return;}onImport({...initialData,...p});setMsg("완료!");}
    catch{setMsg("파싱 오류");}
  }
  function restoreSnapshot(date){
    const snap = snapshots[date];
    if (!snap) return;
    if (!confirm(`${date} 시점 데이터로 되돌릴까? 지금 데이터는 사라져 (미리 내보내기로 백업 권장).`)) return;
    onImport({...initialData, ...snap.data});
    onClose();
  }

  return (
    <Modal title="데이터 백업/복원" onClose={onClose}>
      <div style={{display:"flex",gap:3,background:"#F7F1E8",borderRadius:8,padding:3,marginBottom:"1.2rem",border:"1px solid #E3D6C6"}}>
        {[["export","내보내기"],["import","가져오기"],["snapshot","자동 스냅샷"]].map(([v,l])=>(
          <button key={v} onClick={()=>setTab(v)} style={{flex:1,padding:"0.42rem",borderRadius:5,border:"none",cursor:"pointer",
            background:tab===v?"#A17C59":"transparent",color:tab===v?"white":"#826D58",
            fontSize:"0.78rem",fontWeight:700}}>{l}</button>
        ))}
      </div>
      {tab==="export"&&<div>
        <div style={{display:"flex",gap:16,flexWrap:"wrap",marginBottom:"1rem"}}>
          {[["타임블록",Object.keys(data.timetable||{}).length+"일"],["오답",data.wrongs.length+"개"]].map(([l,v])=>(
            <div key={l} style={{textAlign:"center"}}>
              <div style={{color:"#A17C59",fontSize:"1.3rem",fontWeight:800,fontFamily:"'JetBrains Mono',monospace"}}>{v}</div>
              <div style={{color:"#826D58",fontSize:"0.7rem"}}>{l}</div>
            </div>
          ))}
        </div>
        <p style={{color:"#f59e0b",fontSize:"0.76rem",marginBottom:"1rem"}}>캐시 지우기 전에 반드시 백업해줘.</p>
        <Btn full onClick={doExport}>JSON 내보내기</Btn>
        {showText&&<div style={{marginTop:"1rem"}}>
          <div style={{color:"#22c55e",fontSize:"0.75rem",marginBottom:6}}>전체 선택 후 복사 → 구글 드라이브에 저장</div>
          <textarea readOnly value={jsonText} rows={5} style={{...inp,fontSize:"0.68rem",color:"#826D58",resize:"vertical"}} onFocus={e=>e.target.select()}/>
        </div>}
      </div>}
      {tab==="import"&&<div>
        <textarea value={importText} onChange={e=>setImportText(e.target.value)} rows={6}
          style={{...inp,resize:"vertical",marginBottom:"1rem"}} placeholder="내보낸 JSON 붙여넣기"/>
        {msg&&<div style={{color:msg==="완료!"?"#22c55e":"#ef4444",fontSize:"0.8rem",marginBottom:"0.8rem"}}>{msg}</div>}
        <Btn full color="#f59e0b" onClick={doImport}>가져오기 (덮어쓰기)</Btn>
      </div>}
      {tab==="snapshot"&&<div>
        <p style={{color:"#806D5C",fontSize:"0.78rem",marginBottom:"1rem",lineHeight:1.6}}>
          클라우드 동기화가 성공할 때마다 이 기기에 자동으로 하루치 스냅샷이 남아. 실수로 데이터가 사라졌을 때 최근 7일 중 하나로 되돌릴 수 있어.
        </p>
        {snapshotDates.length===0
          ? <div style={{color:"#8D7966",fontSize:"0.82rem",textAlign:"center",padding:"2rem 0"}}>아직 저장된 스냅샷이 없어</div>
          : snapshotDates.map(d=>{
              const snap=snapshots[d];
              const w=(snap.data.wrongs||[]).length;
              const tt=Object.keys(snap.data.timetable||{}).length;
              return (
                <div key={d} style={{display:"flex",justifyContent:"space-between",alignItems:"center",background:"#FFFCF7",border:"1px solid #E3D6C6",borderRadius:9,padding:"0.7rem 0.9rem",marginBottom:7}}>
                  <div>
                    <div style={{color:"#604B39",fontSize:"0.82rem",fontWeight:700,fontFamily:"'JetBrains Mono',monospace"}}>{d}</div>
                    <div style={{color:"#826D58",fontSize:"0.68rem"}}>오답 {w}개 · 타임블록 {tt}일</div>
                  </div>
                  <button onClick={()=>restoreSnapshot(d)} style={{background:"#f59e0b18",border:"1px solid #f59e0b40",borderRadius:7,color:"#9B701C",cursor:"pointer",fontSize:"0.74rem",fontWeight:700,padding:"0.35rem 0.8rem"}}>이 시점으로</button>
                </div>
              );
            })
        }
      </div>}
    </Modal>
  );
}


// ── 주간/월간 목표 배너 ──────────────────────────────────────────────────────────
function addMonths(dateStr, n) {
  const d = new Date(dateStr); d.setMonth(d.getMonth() + n);
  return d.toISOString().slice(0,10);
}
function weekRangeLabel(dateStr) {
  const d = new Date(dateStr);
  const day = d.getDay();
  const mon = new Date(d); mon.setDate(d.getDate() - (day===0?6:day-1));
  const sun = new Date(mon); sun.setDate(mon.getDate()+6);
  const fmt = x => `${x.getMonth()+1}/${x.getDate()}`;
  return `${fmt(mon)} ~ ${fmt(sun)}`;
}

// ── 목표 섹션 (주/달 독립 네비게이션 — 언제든 손쉽게 세우고 수정) ─────────────────
// ── 목표 전용 페이지 (월 단위로 이동, 그 달의 주차별 목표를 카드로 펼쳐 보여줌) ─────
function GoalOverview({data, setData}) {
  const [monthOffset,setMonthOffset]=useState(0);
  const baseDate = addMonths(todayStr(), monthOffset);
  const monthKey = getMonthKey(baseDate);
  const isCurrentMonth = monthOffset===0;
  const d = new Date(baseDate);
  const year = d.getFullYear();
  const month = d.getMonth();
  const daysInMonth = new Date(year, month+1, 0).getDate();

  const saveGoal=g=>{
    setData(dt=>{
      const list=[...(dt.goalItems||[])];
      const idx=list.findIndex(x=>x.id===g.id);
      if(idx>=0) list[idx]=g; else list.push(g);
      return {...dt,goalItems:list};
    });
  };
  const setGoalStatus=(id,status)=>{
    setData(dt=>({...dt,goalItems:(dt.goalItems||[]).map(g=>g.id===id?{...g,status}:g)}));
  };
  const deleteGoal=id=>{
    setData(dt=>({...dt,goalItems:(dt.goalItems||[]).filter(g=>g.id!==id)}));
  };

  // 이 달에 걸친 모든 ISO 주차 키를 날짜 순서대로 모으기 (중복 제거, 순서 유지)
  const weekKeysInMonth=[];
  for(let dayNum=1; dayNum<=daysInMonth; dayNum++){
    const ds=`${year}-${String(month+1).padStart(2,"0")}-${String(dayNum).padStart(2,"0")}`;
    const wk=getWeekKey(ds);
    if(!weekKeysInMonth.some(w=>w.key===wk)) weekKeysInMonth.push({key:wk, sampleDate:ds});
  }

  const monthGoals=(data.goalItems||[]).filter(g=>g.scope==="month"&&g.scopeKey===monthKey);
  const monthDone=monthGoals.filter(g=>g.status==="done").length;

  const MONTH_KO=["1월","2월","3월","4월","5월","6월","7월","8월","9월","10월","11월","12월"];

  return (
    <div>
      {/* 월 이동 네비게이터 */}
      <div style={{display:"flex",alignItems:"center",justifyContent:"center",gap:14,marginBottom:"1.3rem"}}>
        <button onClick={()=>setMonthOffset(o=>o-1)} style={{background:"#FFFCF7",border:"1px solid #E3D6C6",borderRadius:8,color:"#806D5C",cursor:"pointer",fontSize:"1.1rem",padding:"0.3rem 0.8rem"}}>‹</button>
        <div style={{textAlign:"center"}}>
          <div style={{color:"#604B39",fontSize:"1.05rem",fontWeight:900}}>{year}년 {MONTH_KO[month]}</div>
          {!isCurrentMonth && <div onClick={()=>setMonthOffset(0)} style={{color:"#A17C59",fontSize:"0.68rem",cursor:"pointer",textDecoration:"underline",marginTop:2}}>이번 달로</div>}
        </div>
        <button onClick={()=>setMonthOffset(o=>o+1)} style={{background:"#FFFCF7",border:"1px solid #E3D6C6",borderRadius:8,color:"#806D5C",cursor:"pointer",fontSize:"1.1rem",padding:"0.3rem 0.8rem"}}>›</button>
      </div>

      {/* 이 달의 월간 목표 */}
      <div style={{background:"#f59e0b10",border:"1px solid #f59e0b35",borderRadius:14,padding:"1.1rem",marginBottom:"1.3rem"}}>
        <MonthGoalBlock monthKey={monthKey} goals={monthGoals} onSave={saveGoal} onStatus={setGoalStatus} onDelete={deleteGoal}/>
      </div>

      {/* 이 달에 걸친 주차별 목표 카드들 */}
      <div style={{color:"#806D5C",fontSize:"0.72rem",marginBottom:8,paddingLeft:2}}>
        이 달의 주간 목표 ({weekKeysInMonth.length}주)
      </div>
      <div style={{display:"flex",flexDirection:"column",gap:10}}>
        {weekKeysInMonth.map(({key,sampleDate},i)=>(
          <WeekGoalCard key={key} weekKey={key} sampleDate={sampleDate} weekIndex={i+1}
            goals={(data.goalItems||[]).filter(g=>g.scope==="week"&&g.scopeKey===key)}
            onSave={saveGoal} onStatus={setGoalStatus} onDelete={deleteGoal}/>
        ))}
      </div>
    </div>
  );
}

function MonthGoalBlock({monthKey, goals, onSave, onStatus, onDelete}) {
  const [modalOpen,setModalOpen]=useState(false);
  const [editGoal,setEditGoal]=useState(null);
  const done=goals.filter(g=>g.status==="done").length;
  return (
    <div>
      <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:10}}>
        <span style={{color:"#f59e0b",fontSize:"0.85rem",fontWeight:900}}>🏁 이 달의 목표</span>
        {goals.length>0&&<span style={{color:"#d97706",fontSize:"0.72rem",fontFamily:"'JetBrains Mono',monospace",fontWeight:700}}>{done}/{goals.length}</span>}
        <div style={{flex:1}}/>
        <button onClick={()=>{setEditGoal(null);setModalOpen(true);}} style={{background:"#f59e0b20",border:"1px solid #f59e0b40",borderRadius:7,color:"#9B701C",cursor:"pointer",fontSize:"0.74rem",fontWeight:700,padding:"0.25rem 0.65rem"}}>+ 목표 추가</button>
      </div>
      {goals.length===0
        ? <div style={{color:"#78716c",fontSize:"0.78rem"}}>이 달의 목표가 아직 없어. 위 버튼으로 세워봐.</div>
        : <div style={{display:"flex",flexDirection:"column",gap:6}}>
            {goals.map(g=><GoalCard key={g.id} goal={g} onStatus={onStatus} onEdit={g=>{setEditGoal(g);setModalOpen(true);}} onDelete={onDelete}/>)}
          </div>
      }
      {modalOpen && (
        <GoalForm editData={editGoal} scope="month" scopeKey={monthKey}
          onSave={g=>{onSave(g);setModalOpen(false);setEditGoal(null);}}
          onClose={()=>{setModalOpen(false);setEditGoal(null);}}/>
      )}
    </div>
  );
}

function WeekGoalCard({weekKey, sampleDate, weekIndex, goals, onSave, onStatus, onDelete}) {
  const [open,setOpen]=useState(true);
  const [modalOpen,setModalOpen]=useState(false);
  const [editGoal,setEditGoal]=useState(null);
  const done=goals.filter(g=>g.status==="done").length;
  const label=weekRangeLabel(sampleDate);
  const isCurrentWeek = getWeekKey(todayStr())===weekKey;

  return (
    <div style={{background:"#FFFCF7",border:`1px solid ${isCurrentWeek?"#A17C5950":"#E3D6C6"}`,borderRadius:12,overflow:"hidden"}}>
      <div onClick={()=>setOpen(o=>!o)} style={{padding:"0.7rem 0.9rem",cursor:"pointer",display:"flex",alignItems:"center",gap:8}}>
        <span style={{color:isCurrentWeek?"#AD8A69":"#806D5C",fontSize:"0.68rem",fontFamily:"'JetBrains Mono',monospace",fontWeight:700,flexShrink:0}}>{weekIndex}주차</span>
        <span style={{color:"#806D5C",fontSize:"0.74rem"}}>{label}</span>
        {isCurrentWeek&&<span style={{background:"#A17C5920",color:"#AD8A69",fontSize:"0.62rem",padding:"0.08rem 0.4rem",borderRadius:99,fontWeight:700}}>이번 주</span>}
        {goals.length>0&&<span style={{color:"#826D58",fontSize:"0.68rem",fontFamily:"'JetBrains Mono',monospace"}}>({done}/{goals.length})</span>}
        <div style={{flex:1}}/>
        <button onClick={e=>{e.stopPropagation();setEditGoal(null);setModalOpen(true);setOpen(true);}} style={{background:"none",border:"none",color:"#A17C59",cursor:"pointer",fontSize:"0.7rem",fontWeight:700}}>+ 추가</button>
        <span style={{color:"#826D58",fontSize:"0.68rem"}}>{open?"▲":"▼"}</span>
      </div>
      {open&&(
        <div style={{padding:"0 0.9rem 0.85rem",borderTop:"1px solid #14161f"}}>
          {goals.length===0
            ? <div style={{color:"#826D58",fontSize:"0.75rem",paddingTop:8}}>목표 없음</div>
            : <div style={{display:"flex",flexDirection:"column",gap:5,paddingTop:8}}>
                {goals.map(g=><GoalCard key={g.id} goal={g} onStatus={onStatus} onEdit={g=>{setEditGoal(g);setModalOpen(true);}} onDelete={onDelete}/>)}
              </div>
          }
        </div>
      )}
      {modalOpen && (
        <GoalForm editData={editGoal} scope="week" scopeKey={weekKey}
          onSave={g=>{onSave(g);setModalOpen(false);setEditGoal(null);}}
          onClose={()=>{setModalOpen(false);setEditGoal(null);}}/>
      )}
    </div>
  );
}

// ── 학습 시간 연구소: 원본 데이터 기반, 평가/추천 없음 ────────────────────────────
const num = x => Number.isFinite(Number(x)) && x!==null && x!=="" ? Number(x) : null;
const fmt = (v,d=1)=>v===null||!Number.isFinite(v)?"—":Number(v).toFixed(d);
const dateAdd=(date,days)=>{const d=new Date(date+"T12:00:00");d.setDate(d.getDate()+days);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;};
const dayOfWeek=date=>new Date(date+"T12:00:00").getDay();
// 학교 6·7교시 자동 제외는 사용하지 않음. 모든 시간은 실제 기록으로만 분류한다.
const windowMinutes=1170; // 07:00~다음 날 02:30
const timeSlotInWindow=slot=>{const clock=((START_HOUR*60+Number(slot)*10)%1440);return clock>=420||clock<150;};
const slotClock=slot=>(START_HOUR*60+Number(slot)*10)%1440;
const validQty=p=>num(p.actualQty);
const planStats=p=>{
 const q=validQty(p),target=num(p.targetQty),est=num(p.expectedMinutes),actual=num(p.totalMinutes);
 const finished=p.status==="done"||p.status==="failed"||p.date<studyDayStr();
 const complete=target!==null&&target>0?q!==null&&q>=target:p.status==="done";
 const started=(actual!==null&&actual>0)||(q!==null&&q>0);
 const partial=!complete&&started;
 return {q,target,est,actual,finished,complete,started,partial,rate:q>0&&actual!==null?actual/q:null,error:complete&&est!==null&&actual!==null?actual-est:null};
};
function TinyLine({rows,keys,labels,height=180}){
 const w=700,h=height,pad=30;
 const vals=rows.flatMap(r=>keys.map(k=>r[k]).filter(v=>v!==null&&Number.isFinite(v)));
 if(!vals.length)return <div style={{color:"#806D5C",padding:24,textAlign:"center"}}>표시할 기록 없음</div>;
 let min=Math.min(0,...vals),max=Math.max(1,...vals);if(min===max)max=min+1;
 const x=i=>pad+(rows.length===1?0:i*(w-2*pad)/(rows.length-1));
 const y=v=>h-pad-(v-min)/(max-min)*(h-2*pad);
 const colors=["#AD8A69","#22c55e","#f59e0b","#ef4444","#38bdf8"];
 return <div style={{overflowX:"auto"}}><svg viewBox={`0 0 ${w} ${h}`} style={{width:"100%",minWidth:310,maxHeight:height}} role="img" aria-label={labels.join(', ')+' 변화 그래프'}>
  <line x1={pad} y1={h-pad} x2={w-pad} y2={h-pad} stroke="#42465a"/>
  <line x1={pad} y1={pad} x2={pad} y2={h-pad} stroke="#42465a"/>
  {[0,.5,1].map(t=><g key={t}><line x1={pad} x2={w-pad} y1={y(min+(max-min)*t)} y2={y(min+(max-min)*t)} stroke="#222637"/><text x={pad-5} y={y(min+(max-min)*t)+4} fill="#806D5C" fontSize="11" textAnchor="end">{fmt(min+(max-min)*t,1)}</text></g>)}
  {keys.map((k,j)=>{const segments=[];let seg=[];rows.forEach((r,i)=>{if(r[k]!==null&&Number.isFinite(r[k]))seg.push(`${x(i)},${y(r[k])}`);else if(seg.length){segments.push(seg);seg=[];}});if(seg.length)segments.push(seg);return <g key={k}>{segments.map((points,z)=><polyline key={z} fill="none" stroke={colors[j%colors.length]} strokeWidth="2.5" points={points.join(" ")}/>)}{rows.map((r,i)=>r[k]!==null&&Number.isFinite(r[k])?<circle key={i} cx={x(i)} cy={y(r[k])} r="3" fill={colors[j%colors.length]}><title>{r.label}: {labels[j]} {fmt(r[k],2)}</title></circle>:null)}</g>})}
  {rows.map((r,i)=>(rows.length<=14||i%Math.ceil(rows.length/12)===0)?<text key={i} x={x(i)} y={h-8} fontSize="10" fill="#777d91" textAnchor="middle">{r.label.slice(5)}</text>:null)}
 </svg><div style={{display:"flex",gap:14,flexWrap:"wrap",fontSize:"0.72rem",marginTop:4}}>{labels.map((l,i)=><span key={l} style={{color:colors[i]}}>● {l}</span>)}</div></div>;
}
function StudyAnalytics({data,setData}){
 const [period,setPeriod]=useState("30");
 const [subject,setSubject]=useState("전체");
 const [activity,setActivity]=useState("전체");
 const [anchor,setAnchor]=useState(studyDayStr());
 const [customStart,setCustomStart]=useState("16:30");
 const [customEnd,setCustomEnd]=useState("17:30");
 const [customType,setCustomType]=useState("휴식");
 const [customDate,setCustomDate]=useState(studyDayStr());
 const days=Number(period);
 const first=dateAdd(anchor,1-days);
 const dates=Array.from({length:days},(_,i)=>dateAdd(first,i));
 const measuredPlans=recordedPlans(data);
 const plans=measuredPlans.filter(p=>p.status!=="deletedLog"&&p.date>=first&&p.date<=anchor&&(!subject||subject==="전체"||p.subject===subject)&&(!activity||activity==="전체"||p.activity===activity));
 const analyzed=plans.map(p=>({...p,_s:planStats(p)}));
 const finished=analyzed.filter(p=>p._s.finished);
 const done=finished.filter(p=>p._s.complete).length,partial=finished.filter(p=>p._s.partial).length;
 const notStarted=finished.filter(p=>!p._s.started&&!p._s.complete).length;
 const started=finished.filter(p=>p._s.started).length;
 const rated=finished.filter(p=>num(p.planRating)!==null&&num(p.planRating)>=1&&num(p.planRating)<=5);
 const totalActual=analyzed.reduce((n,p)=>n+(p._s.actual||0),0);
 const qtyRows=analyzed.filter(p=>p.activity&&p._s.q>0&&p._s.actual!==null);
 const totalQty=qtyRows.reduce((n,p)=>n+p._s.q,0);
 const measuredMinutes=qtyRows.reduce((n,p)=>n+p._s.actual,0);
 const full=finished.filter(p=>p._s.complete&&p._s.est!==null&&p._s.actual!==null);
 const errors=full.map(p=>p._s.error);
 const mae=errors.length?errors.reduce((a,v)=>a+Math.abs(v),0)/errors.length:null;
 const wape=full.reduce((a,p)=>a+(p._s.actual||0),0)>0?errors.reduce((a,v)=>a+Math.abs(v),0)/full.reduce((a,p)=>a+p._s.actual,0)*100:null;
 const groupSize=days===1?1:days===7?1:days===30?1:7;
 const groups=[];
 for(let i=0;i<dates.length;i+=groupSize){
  const ds=dates.slice(i,i+groupSize),bucket=analyzed.filter(p=>ds.includes(p.date));
  const valid=bucket.filter(p=>p._s.complete&&p._s.est!==null&&p._s.actual!==null);
  const withRate=bucket.filter(p=>p.activity&&p._s.q>0&&p._s.actual!==null);
  const rr=bucket.filter(p=>num(p.planRating)>=1&&num(p.planRating)<=5);
  const completed=bucket.filter(p=>p._s.finished);
  const starCounts=[1,2,3,4,5].map(k=>rr.filter(p=>Number(p.planRating)===k).length);
  groups.push({label:ds[0],expected:valid.length?valid.reduce((n,p)=>n+p._s.est,0):null,actual:valid.length?valid.reduce((n,p)=>n+p._s.actual,0):null,error:valid.length?valid.reduce((n,p)=>n+p._s.error,0):null,rate:withRate.length?withRate.reduce((n,p)=>n+p._s.actual,0)/withRate.reduce((n,p)=>n+p._s.q,0):null,stars:rr.length?rr.reduce((n,p)=>n+Number(p.planRating),0)/rr.length:null,star1:rr.length?starCounts[0]:null,star2:rr.length?starCounts[1]:null,star3:rr.length?starCounts[2]:null,star4:rr.length?starCounts[3]:null,star5:rr.length?starCounts[4]:null,completion:completed.length?100*completed.filter(p=>p._s.complete).length/completed.length:null,partial:completed.length?100*completed.filter(p=>p._s.partial).length/completed.length:null,started:completed.length?100*completed.filter(p=>p._s.started).length/completed.length:null});
 }
 // 목표 연결 색칠은 목표 시간에 반영하고, 계획 외 색칠은 시간 사용 통계에만 반영.
 const timeDaily=dates.map(ds=>{
  const painted=data.timetable?.[ds]||{};
  const index=slotMetadataIndex(data);
  const labels=data.timeLabels?.[ds]||[];
  const studySlots=new Set(),fillerSlots=new Set(),markedSlots=new Set();
  for(let i=0;i<TOTAL_SLOTS;i++){
   if(!timeSlotInWindow(i))continue;
   if(SUBJECTS.includes(slotSubject(painted[i],index)))studySlots.add(i);
   if(slotSubject(painted[i],index)===FILLER_SLOT)fillerSlots.add(i);
  }
  const labelCounts={"휴식":0,"이탈":0,"개인 일정":0};
  for(const label of labels){
   const start=Number(label.start),end=Number(label.end);
   if(!Number.isFinite(start)||!Number.isFinite(end))continue;
   for(let i=0;i<TOTAL_SLOTS;i++){
    if(!timeSlotInWindow(i)||fillerSlots.has(i)||studySlots.has(i))continue;
    const t=slotClock(i);const offset=t<420?t+1440:t;
    if(offset>=start&&offset<end&&!markedSlots.has(i)){
     markedSlots.add(i);if(labelCounts[label.type]!==undefined)labelCounts[label.type]++;
    }
   }
  }
  const availableSlots=Array.from({length:TOTAL_SLOTS},(_,i)=>i).filter(i=>timeSlotInWindow(i));
  const paintedAvailable=availableSlots.filter(i=>studySlots.has(i)).length;
  const unrecorded=Math.max(0,availableSlots.length-paintedAvailable-fillerSlots.size-markedSlots.size)*10;
  return {date:ds,study:studySlots.size*10,available:availableSlots.length*10,rest:labelCounts["휴식"]*10,off:labelCounts["이탈"]*10,personal:labelCounts["개인 일정"]*10,unrecorded,filler:fillerSlots.size*10};
 });
 const timeGroups=[];
 for(let i=0;i<timeDaily.length;i+=groupSize){const slice=timeDaily.slice(i,i+groupSize);timeGroups.push({label:slice[0].date,...Object.fromEntries(["study","available","rest","off","personal","unrecorded","filler"].map(k=>[k,slice.reduce((n,r)=>n+r[k],0)/60]))});}
 const card={background:"#FFFCF7",border:"1px solid #E3D6C6",borderRadius:12,padding:14,marginBottom:12};
 const rowStyle={display:"flex",gap:8,flexWrap:"wrap",alignItems:"center",marginBottom:12};
 const filteredByGroup=ACTIVITIES.flatMap(a=>SUBJECTS.map(sub=>{
  const ps=measuredPlans.filter(p=>p.date>=first&&p.date<=anchor&&p.subject===sub&&p.activity===a&&p.status!=="deletedLog");
  const doneP=ps.filter(p=>planStats(p).finished);
  if(!ps.length)return null;
  const withQ=ps.filter(p=>planStats(p).rate!==null);
  const e=ps.filter(p=>planStats(p).error!==null);
  const stars=ps.filter(p=>num(p.planRating)>=1&&num(p.planRating)<=5);
  return {subject:sub,activity:a,count:doneP.length,complete:doneP.filter(p=>planStats(p).complete).length,partial:doneP.filter(p=>planStats(p).partial).length,none:doneP.filter(p=>!planStats(p).started&&!planStats(p).complete).length,avg:withQ.length?withQ.reduce((n,p)=>n+p.totalMinutes,0)/withQ.reduce((n,p)=>n+Number(p.actualQty),0):null,expected:e.length?e.reduce((n,p)=>n+Number(p.expectedMinutes),0):null,actual:e.length?e.reduce((n,p)=>n+Number(p.totalMinutes),0):null,starCounts:[1,2,3,4,5].map(k=>stars.filter(p=>Number(p.planRating)===k).length)};
 })).filter(Boolean).filter(r=>(subject==="전체"||r.subject===subject)&&(activity==="전체"||r.activity===activity));
 function exportCSV(){
  const headers=["date","subject","activity","content","status","targetQty","actualQty","expectedMinutes","actualMinutes","errorMinutes","rating","started","completed"];
  const rows=[headers,...analyzed.map(p=>[p.date,p.subject,p.activity||"",p.content,p.status,p.targetQty??"",p.actualQty??"",p.expectedMinutes??"",p.totalMinutes??"",p._s.error??"",p.planRating??"",p._s.started?1:0,p._s.complete?1:0])];
  const csv='\ufeff'+rows.map(r=>r.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join('\r\n');
  const blob=new Blob([csv],{type:'text/csv;charset=utf-8;'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`STUDY_OS_${first}_${anchor}.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 function exportReport(){
  const text=[`STUDY_OS 학습 데이터 보고서`,`기간: ${first} ~ ${anchor}`,`분석 과목: ${subject} / 활동: ${activity}`,`마감 계획: ${finished.length} / 완료 ${done} / 부분 ${partial} / 미시작 ${notStarted}`,`착수율: ${finished.length?fmt(started/finished.length*100):'—'}%`,`완료율: ${finished.length?fmt(done/finished.length*100):'—'}%`,`실제 측정 학습 시간: ${totalActual}분`,`단위당 시간: ${totalQty?fmt(measuredMinutes/totalQty,2):'—'}`,`평균 절대 예측 오차: ${fmt(mae,2)}분`,`WAPE: ${fmt(wape,2)}%`,`직접 입력 별점: ${rated.length?fmt(rated.reduce((n,p)=>n+Number(p.planRating),0)/rated.length,2):'—'}`,``,...filteredByGroup.map(r=>`${r.subject} / ${r.activity} | 마감 ${r.count}, 완료 ${r.complete}, 부분 ${r.partial}, 미시작 ${r.none}, 분/단위 ${fmt(r.avg,2)}, 예상 ${fmt(r.expected)}분, 실제 ${fmt(r.actual)}분, 별점 1~5개수 ${r.starCounts.join('/')}`),``,`시간 사용 (타임테이블 기준, 10분 단위)`,...timeDaily.map(r=>`${r.date} | 공부 ${r.study}분 | 휴식 ${r.rest}분 | 확인 이탈 ${r.off}분 | 개인 일정 ${r.personal}분 | 미기록 ${r.unrecorded}분 | 미집계 표시 ${r.filler}분`)];
  const blob=new Blob(['\ufeff'+text.join('\n')],{type:'text/plain;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`STUDY_OS_REPORT_${first}_${anchor}.txt`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 function saveTimeLabel(){
  const [sh,sm]=customStart.split(':').map(Number),[eh,em]=customEnd.split(':').map(Number);
  const start=sh*60+sm+(sh<7?1440:0),end=eh*60+em+(eh<7?1440:0);
  if(end<=start||start<420||end>1590){alert('시간 범위를 확인해줘. 07:00~다음 날 02:30 사이로 입력해.');return;}
  setData(d=>({...d,timeLabels:{...(d.timeLabels||{}),[customDate]:[...(d.timeLabels?.[customDate]||[]),{id:makeRandomId(),type:customType,start,end}]}}));
 }
 return <div>
  <div style={{...card}}><h2 style={{color:'#e5e7eb',fontSize:'1.05rem',marginBottom:8}}>📊 학습 데이터 분석 · 원본 수치만 표시</h2>
   <div style={rowStyle}><input type="date" value={anchor} onChange={e=>setAnchor(e.target.value)} style={{...inp,flex:'1 1 150px'}}/><select value={period} onChange={e=>setPeriod(e.target.value)} style={{...inp,flex:'1 1 100px'}}>{[["1","1일"],["7","1주"],["30","1달"],["90","3달"]].map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></div>
   <div style={rowStyle}><select value={subject} onChange={e=>setSubject(e.target.value)} style={{...inp,flex:1}}><option>전체</option>{SUBJECTS.map(s=><option key={s}>{s}</option>)}</select><select value={activity} onChange={e=>setActivity(e.target.value)} style={{...inp,flex:1}}><option>전체</option>{ACTIVITIES.map(s=><option key={s}>{s}</option>)}</select></div>
   <div style={{color:'#806D5C',fontSize:'0.72rem'}}>분석 기간 {first} ~ {anchor} · 기록이 없는 항목은 0과 구별하여 — 표시</div>
  </div>
  <div style={{display:'grid',gridTemplateColumns:'repeat(2,minmax(0,1fr))',gap:8,marginBottom:12}}>{[["마감된 계획",finished.length+"개"],["완료 / 부분 / 미시작",`${done} / ${partial} / ${notStarted}`],["완료율",finished.length?fmt(done/finished.length*100)+'%':'—'],["착수율",finished.length?fmt(started/finished.length*100)+'%':'—'],["실측 학습 시간",fmt(totalActual,0)+'분'],["단위당 평균",totalQty?fmt(measuredMinutes/totalQty,2):'—'],["예측 MAE",mae!==null?fmt(mae,2)+'분':'—'],["예측 WAPE",wape!==null?fmt(wape,2)+'%':'—']].map(([k,v])=><div key={k} style={card}><div style={{color:'#806D5C',fontSize:'0.68rem'}}>{k}</div><div style={{color:'#e5e7eb',fontWeight:800,fontSize:'1.1rem',marginTop:4}}>{v}</div></div>)}</div>
  {[["예상 시간 vs 실제 시간",["expected","actual"],["예상(분)","실제(분)"]],["예상 시간 오차 (실제−예상)",["error"],["오차(분)"]],["단위당 실제 소요 시간",["rate"],["분/문제 또는 분/쪽"]],["계획 완료율·착수율·부분 수행률",["completion","started","partial"],["완료율(%)","착수율(%)","부분 수행률(%)"]],["직접 입력 별점 평균",["stars"],["별점(1~5)"]],["별점 1~5점 각각의 개수",["star1","star2","star3","star4","star5"],["★1 개수","★2 개수","★3 개수","★4 개수","★5 개수"]]].map(([title,keys,labels])=><div key={title} style={card}><h3 style={{color:'#e5e7eb',fontSize:'0.88rem',marginBottom:9}}>{title}</h3><TinyLine rows={groups} keys={keys} labels={labels}/></div>)}
  <div style={card}><h3 style={{color:'#e5e7eb',fontSize:'0.9rem',marginBottom:10}}>과목 × 4개 활동 · 원본 집계</h3><div style={{overflowX:'auto'}}><table style={{borderCollapse:'collapse',width:'100%',fontSize:'0.7rem',color:'#604B39',whiteSpace:'nowrap'}}><thead><tr>{['과목','활동','마감','완료','부분','미시작','분/단위','예상(분)','실제(분)','★1','★2','★3','★4','★5'].map(k=><th key={k} style={{padding:7,borderBottom:'1px solid #30364a'}}>{k}</th>)}</tr></thead><tbody>{filteredByGroup.map(r=><tr key={r.subject+r.activity}>{[r.subject,r.activity,r.count,r.complete,r.partial,r.none,fmt(r.avg,2),fmt(r.expected,0),fmt(r.actual,0),...r.starCounts].map((v,i)=><td key={i} style={{padding:7,borderBottom:'1px solid #202638',textAlign:i>1?'right':'left'}}>{v}</td>)}</tr>)}</tbody></table>{!filteredByGroup.length&&<p style={{color:'#806D5C',padding:15}}>해당 기간에 분류된 계획 없음</p>}</div></div>
  <div style={card}><h3 style={{color:'#e5e7eb',fontSize:'0.9rem',marginBottom:9}}>시간 사용 · 직접 색칠 포함</h3><p style={{color:'#806D5C',fontSize:'0.72rem',marginBottom:10}}>학교 시간 자동 제외는 사용하지 않아. 과목 색칠은 공부 시간에만 포함하고, 미집계 색칠은 공부량·계획 통계에 포함하지 않아. 미기록은 낭비로 단정하지 않아.</p>
   <TinyLine rows={timeGroups} keys={['study','filler','rest','off','personal','unrecorded']} labels={['색칠된 공부(시간)','미집계(시간)','휴식(시간)','확인 이탈(시간)','개인 일정(시간)','미기록(시간)']}/>
   <div style={{color:'#806D5C',fontSize:'0.72rem',marginTop:8}}>전체 색칠 공부 {fmt(timeDaily.reduce((n,r)=>n+r.study,0)/60,1)}시간 · 미집계 표시 {fmt(timeDaily.reduce((n,r)=>n+r.filler,0)/60,1)}시간 · 확인 이탈 {fmt(timeDaily.reduce((n,r)=>n+r.off,0)/60,1)}시간 · 미기록 {fmt(timeDaily.reduce((n,r)=>n+r.unrecorded,0)/60,1)}시간</div>
  </div>
  <div style={card}><h3 style={{color:'#e5e7eb',fontSize:'0.9rem',marginBottom:10}}>휴식·이탈·개인 일정 기록 (선택)</h3><div style={rowStyle}><input type="date" value={customDate} onChange={e=>setCustomDate(e.target.value)} style={{...inp,flex:1}}/><select value={customType} onChange={e=>setCustomType(e.target.value)} style={{...inp,flex:1}}>{['휴식','이탈','개인 일정'].map(x=><option key={x}>{x}</option>)}</select></div><div style={rowStyle}><input type="time" value={customStart} onChange={e=>setCustomStart(e.target.value)} style={{...inp,flex:1}}/><input type="time" value={customEnd} onChange={e=>setCustomEnd(e.target.value)} style={{...inp,flex:1}}/><button onClick={saveTimeLabel} style={{...inp,width:'auto',background:'#A17C59',color:'white',cursor:'pointer'}}>기록</button></div>
   {(data.timeLabels?.[customDate]||[]).map(t=><div key={t.id} style={{display:'flex',justifyContent:'space-between',color:'#806D5C',fontSize:'0.74rem',padding:4}}><span>{t.type} · {String(Math.floor(t.start%1440/60)).padStart(2,'0')}:{String(t.start%60).padStart(2,'0')}~{String(Math.floor(t.end%1440/60)).padStart(2,'0')}:{String(t.end%60).padStart(2,'0')}</span><button onClick={()=>setData(d=>({...d,timeLabels:{...(d.timeLabels||{}),[customDate]:(d.timeLabels?.[customDate]||[]).filter(x=>x.id!==t.id)}}))} style={{background:'none',border:0,color:'#ef4444',cursor:'pointer'}}>삭제</button></div>)}
  </div>
  <div style={{...rowStyle,marginBottom:24}}><button onClick={exportCSV} style={{...inp,flex:1,background:'#232c45',color:'#e5e7eb',cursor:'pointer'}}>CSV 원본 다운로드</button><button onClick={exportReport} style={{...inp,flex:1,background:'#43366e',color:'#e5e7eb',cursor:'pointer'}}>TXT 보고서 다운로드</button><button onClick={()=>window.print()} style={{...inp,flex:1,background:'#2c4739',color:'#e5e7eb',cursor:'pointer'}}>인쇄 / PDF 저장</button></div>
 </div>;
}

// ── 스케줄 뷰 (타임테이블 + 계획 동시) ──────────────────────────────────────────
// ── 밤 마무리 한줄 (매일 밤 쓰는 전용 메모, 취소/수정 가능) ────────────────────────
function NightNoteCard({date, note, onSave, onDelete}) {
  const [editing,setEditing]=useState(false);
  const [text,setText]=useState(note||"");

  useEffect(()=>{ setText(note||""); },[note]);

  function commit(){
    const trimmed=text.trim();
    if(!trimmed){ setEditing(false); return; }
    onSave(trimmed);
    setEditing(false);
  }
  function cancel(){
    setText(note||"");
    setEditing(false);
  }

  const hasNote = !!(note&&note.trim());

  return (
    <div style={{
      background:"#f59e0b0c", border:"1px solid #f59e0b30", borderRadius:11,
      padding:"0.8rem 1rem", marginTop:12
    }}>
      <div style={{display:"flex",alignItems:"center",gap:8,marginBottom: (editing||hasNote) ? 7 : 0}}>
        <span style={{color:"#f59e0b",fontSize:"0.75rem",fontWeight:800}}>🌙 오늘 밤 마무리 한줄</span>
        {!editing && (
          <button onClick={()=>setEditing(true)} style={{background:"none",border:"none",color:"#f59e0b",cursor:"pointer",fontSize:"0.72rem",marginLeft:"auto"}}>
            {hasNote?"수정":"+ 쓰기"}
          </button>
        )}
        {hasNote && !editing && (
          <button onClick={onDelete} style={{background:"none",border:"none",color:"#826D58",cursor:"pointer",fontSize:"0.7rem"}}>삭제</button>
        )}
      </div>

      {editing ? (
        <div>
          <input autoFocus value={text} onChange={e=>setText(e.target.value)}
            onKeyDown={e=>{ if(e.key==="Enter") commit(); if(e.key==="Escape") cancel(); }}
            style={{...inp, marginBottom:8}} placeholder="오늘 하루 한 줄로 정리하면?"/>
          <div style={{display:"flex",gap:6}}>
            <button onClick={commit} style={{flex:1,padding:"0.4rem",borderRadius:7,border:"none",background:"#f59e0b",color:"white",fontSize:"0.76rem",fontWeight:700,cursor:"pointer"}}>저장</button>
            <button onClick={cancel} style={{flex:1,padding:"0.4rem",borderRadius:7,border:"1px solid #D5C4B0",background:"transparent",color:"#806D5C",fontSize:"0.76rem",cursor:"pointer"}}>취소</button>
          </div>
        </div>
      ) : hasNote ? (
        <div onClick={()=>setEditing(true)} style={{color:"#604B39",fontSize:"0.82rem",cursor:"pointer",lineHeight:1.6}}>{note}</div>
      ) : null}
    </div>
  );
}

// ── 스케줄 뷰 (타임테이블 + 계획 동시) ──────────────────────────────────────────
function ScheduleView({data,setData,initDate,activeTimer,onStopTimer}) {
  const [date,setDate]=useState(initDate||studyDayStr());
  const [paintSubject,setPaintSubject]=useState("");
  const [selectedId,setSelectedId]=useState(null);
  const [mode,setMode]=useState("paint");
  const [preview,setPreview]=useState(null);
  const stroke=useRef(null);
  const [undoStack,setUndoStack]=useState([]);
  const [planModal,setPlanModal]=useState(null);
  const [editPlan,setEditPlan]=useState(null);
  const [detailId,setDetailId]=useState(null);
  const [rateId,setRateId]=useState(null);
  const [blockEdit,setBlockEdit]=useState(null);
  const [planView,setPlanView]=useState("day");
  const [batchReviewOpen,setBatchReviewOpen]=useState(false);
  const [goalClipboard,setGoalClipboard]=useState(loadGoalClipboard);
  const [clipboardNotice,setClipboardNotice]=useState("");
  const [pastePending,setPastePending]=useState(null);
  const clipboardRef=useRef(goalClipboard);
  const pasteLock=useRef(false);
  function copyGoals(plans,sourceDate=date){
    const goals=plans.map(goalTemplate).filter(Boolean);
    if(!goals.length){setClipboardNotice("복사할 학습 목표가 없어.");return false;}
    const clip={version:1,sourceDate,goals};
    clipboardRef.current=clip;goalClipboardMemory=clip;setGoalClipboard(clip);
    try{localStorage.setItem(PLAN_CLIPBOARD_KEY,JSON.stringify(clip));}catch{}
    setClipboardNotice(`${goals.length}개 복사 완료 · 날짜 선택 후 붙여넣기`);
    return true;
  }
  function pasteGoals(destination=date){
    if(pasteLock.current)return;
    const clip=normalizeGoalClipboard(clipboardRef.current)||loadGoalClipboard();
    if(!clip?.goals.length){setClipboardNotice("먼저 목표를 복사해 줘.");return;}
    if(!/^\d{4}-\d{2}-\d{2}$/.test(destination)){setClipboardNotice("붙여넣을 날짜를 확인해 줘.");return;}
    const templates=clip.goals;
    const ids=templates.map(()=>`${Date.now()}-${makeRandomId()}`);
    pasteLock.current=true;
    setPastePending({ids,destination});
    setData(d=>appendGoalTemplates(d,templates,destination,ids));
    setPlanView("day");setClipboardNotice("목표 추가 확인 중…");
  }
  useEffect(()=>{
    if(!pastePending)return;
    const byId=new Map((data.plans2||[]).map(p=>[String(p.id),p]));
    const count=pastePending.ids.filter(id=>byId.get(id)?.date===pastePending.destination&&byId.get(id)?.status==="todo").length;
    if(count===pastePending.ids.length){
      setClipboardNotice(`${pastePending.destination}에 ${count}개 목표 추가 완료`);
      pasteLock.current=false;setPastePending(null);return;
    }
    const t=setTimeout(()=>{pasteLock.current=false;setPastePending(null);setClipboardNotice(`목표 추가 확인 실패 (${count}/${pastePending.ids.length}) · 목록을 확인한 뒤 다시 시도해 줘.`);},3000);
    return ()=>clearTimeout(t);
  },[data.plans2,pastePending]);
  const hours=Array.from({length:TOTAL_HOURS},(_,i)=>(START_HOUR+i)%24);
  const daySlots=data.timetable[date]||{};
  const index=planIndex(data),metadata=slotMetadataIndex(data),codes=goalCodes(data);
  const displaySlots=preview?{...daySlots,...preview}:daySlots;
  const measured=recordedPlans(preview?{...data,timetable:{...data.timetable,[date]:displaySlots}}:data), measuredMap=new Map(measured.map(p=>[String(p.id),p]));
  const totalMins=calcMinutes(displaySlots,data);
  const subMins=calcSubjectMinutes(displaySlots,data);
  const fillerMins=Object.values(displaySlots).filter(v=>slotSubject(v,metadata)===FILLER_SLOT).length*10;
  const dayPlans=(data.plans2||[]).filter(p=>p.date===date&&p.status!=="deletedLog"&&!isOtherPlan(p)&&!isOtherMemo(p)).sort((a,b)=>a.subject.localeCompare(b.subject));
  const dayMemos=(data.plans2||[]).filter(p=>p.date===date&&p.status!=="deletedLog"&&isOtherPlan(p));
  const batchEligiblePlans=dayPlans.filter(p=>p.status!=="done");
  const selected=dayPlans.find(p=>String(p.id)===selectedId)||(!paintSubject?dayPlans[0]||null:null);
  const detailPlan=index.get(detailId),ratePlan=index.get(rateId);
  const codeOf=p=>codes.get(String(resolvePlanRoot(p)))||goalCode(resolvePlanRoot(p));
  const choosePlan=p=>{if(isOtherPlan(p)||isOtherMemo(p))return;setSelectedId(String(p.id));setPaintSubject("");setMode("paint");};
  function changeDate(v){if(!v)return;stroke.current=null;setPreview(null);setDate(v);setSelectedId(null);setPaintSubject("");setBlockEdit(null);}
  function applyPatch(dayDate,patch,expected){
    const before={},after={};
    const current=data.timetable[dayDate]||{};
    for(const [k,v] of Object.entries(patch)){if((expected&&!sameValue(current[k],expected[k]))||sameValue(current[k],v))continue;before[k]=current[k];after[k]=v;}
    if(!Object.keys(after).length)return;
    setUndoStack(h=>[...h.slice(-29),{date:dayDate,before,after}]);
    setData(d=>{const day={...(d.timetable[dayDate]||{})};
      for(const [k,v] of Object.entries(after)){
        if(!sameValue(day[k],(expected||before)[k]))continue;
        if(v===undefined)delete day[k];else day[k]=v;
      }
      return {...d,timetable:{...d.timetable,[dayDate]:day}};
    });
  }
  function undo(){const u=undoStack[undoStack.length-1];if(!u)return;setUndoStack(h=>h.slice(0,-1));
    setData(d=>{const day={...(d.timetable[u.date]||{})};for(const k of Object.keys(u.after)){if(!sameValue(day[k],u.after[k]))continue;if(u.before[k]===undefined)delete day[k];else day[k]=u.before[k];}return {...d,timetable:{...d.timetable,[u.date]:day}};});
  }
  function openBlock(si,dayDate=date){const b=blockAt(data.timetable[dayDate]||{},si);if(!b)return;const id=slotPlanId(b.value);if(id){setSelectedId(id);setPaintSubject("");setPlanView("day");}setBlockEdit({...b,date:dayDate,newStart:b.start,newEnd:b.end,choice:id?`p:${id}`:`s:${slotSubject(b.value)}`});}
  function cellAt(e){const hit=document.elementFromPoint(e.clientX,e.clientY)?.closest("[data-study-slot]");return hit?Number(hit.dataset.studySlot):null;}
  function pointerDown(e){if(e.button!==0&&e.pointerType==="mouse")return;const si=cellAt(e);if(si==null)return;
    if(mode==="edit"){openBlock(si);return;}
    if(mode==="paint"&&((!selected&&!paintSubject)||paintSubject===MEMO_SUBJECT))return;
    e.preventDefault();e.currentTarget.setPointerCapture?.(e.pointerId);
    const value=mode==="erase"?emptySlot():selected?slotForPlan(selected):{kind:"subject",subject:paintSubject};
    stroke.current={id:e.pointerId,date,last:si,patch:{[si]:value},value,base:{...daySlots}};setPreview({...stroke.current.patch});
  }
  function pointerMove(e){const st=stroke.current;if(!st||st.id!==e.pointerId)return;const si=cellAt(e);if(si==null||si===st.last)return;
    for(let i=Math.min(st.last,si);i<=Math.max(st.last,si);i++)st.patch[i]=st.value;st.last=si;setPreview({...st.patch});
  }
  function pointerEnd(e){const st=stroke.current;if(!st||st.id!==e.pointerId)return;stroke.current=null;setPreview(null);applyPatch(st.date,st.patch,st.base);}
  function clearDay(){if(!confirm("이 날 타임테이블의 기록을 모두 지울까? 기존 원본 세션은 보존돼. 실행 취소할 수 있어."))return;
    applyPatch(date,Object.fromEntries(Array.from({length:TOTAL_SLOTS},(_,i)=>[i,emptySlot()])));
  }
  function saveBlock(remove=false){const b=blockEdit;if(!b)return;const day=data.timetable[b.date]||{};
    if(!Array.from({length:b.end-b.start},(_,i)=>b.start+i).every(i=>slotKey(day[i])===slotKey(b.value))){alert("다른 기기에서 기록이 바뀌었어. 다시 열어줘.");setBlockEdit(null);return;}
    if(!remove&&(b.newStart>=b.newEnd||b.newStart<0||b.newEnd>TOTAL_SLOTS)){alert("시작·종료 시간을 확인해줘.");return;}
    let value=b.value;
    if(b.choice.startsWith("p:")){const p=index.get(b.choice.slice(2));if(p&&(!isOtherPlan(p)||slotPlanId(value)===String(p.id)))value=slotForPlan(p);else if(slotPlanId(value)!==b.choice.slice(2)){alert("목표가 삭제되었어.");return;}}
    else {const sub=b.choice.slice(2);if(!remove&&sub===MEMO_SUBJECT&&slotSubject(b.value)!==MEMO_SUBJECT)return;value={kind:"subject",subject:sub};}
    if(!remove&&Array.from({length:b.newEnd-b.newStart},(_,i)=>b.newStart+i).some(i=>(i<b.start||i>=b.end)&&slotSubject(day[i])&&slotKey(day[i])!==slotKey(value))&&!confirm("겹치는 다른 공부 기록을 새 구간으로 바꿀까?"))return;
    const patch={};for(let i=b.start;i<b.end;i++)patch[i]=emptySlot();if(!remove)for(let i=b.newStart;i<b.newEnd;i++)patch[i]=value;
    applyPatch(b.date,patch);setBlockEdit(null);
  }

  function savePlan(p){
    setData(d=>{const list=[...(d.plans2||[])];const idx=list.findIndex(x=>String(x.id)===String(p.id));
      if(idx>=0){const fields=isOtherPlan(list[idx])?(isOtherMemo(list[idx])?["date","content"]:["content"]):["date","subject","content","activity","targetQty","expectedMinutes","actualQty","qualityCorrect","qualityTotal","originalTargetQty","originalExpectedMinutes","rootId"];
        const original=list[idx];const patch={};for(const k of fields)if(!editPlan||!sameValue(p[k],editPlan[k]))patch[k]=p[k];list[idx]={...original,...patch};
      }else if(!editPlan)list.push(isOtherMemo(p)?p:{...p,goalNumber:nextGoalNumber(d)});else return d;
      // A name/subject edit only updates the plan entity; it never re-stamps timeline slots.
      return {...d,plans2:list};});
  }
  function deletePlan(id,deleteReason){
    if(activeTimer?.planId===id){ alert("실행 중인 계획은 타이머를 먼저 정지해줘."); return; }
    setData(d=>{
      const list=[...(d.plans2||[])];
      const idx=list.findIndex(p=>p.id===id);
      if(idx<0)return d;
      const plan=list[idx];
      if(isOtherMemo(plan)){list.splice(idx,1);return {...d,plans2:list};}
      const deletedAt=Date.now();
      const log={
        id:`__deleted__${String(plan.id)}__${deletedAt}__${makeRandomId()}`,
        status:"deletedLog",
        date:"0000-00-00", // 구버전 UI에서도 일반 계획으로 노출되지 않게 숨김
        originalDate:plan.date,
        originalPlanId:plan.id,
        rootId:resolvePlanRoot(plan),
        archivedPlan:{...plan},
        subject:plan.subject,
        content:plan.content,
        previousStatus:plan.status,
        deleteReason:deleteReason||"OTHER",
        deletedAt,
      };
      list.splice(idx,1); // 원본은 진짜 삭제 → 동기화 엔진이 tombstone 생성
      list.push(log);     // 삭제 이유는 별도 로그 item으로 안전하게 보존
      return {...d,plans2:list};
    });
  }
  // 이월 기록은 이전 날짜의 세션을 이동/복제하지 않고 누적 이력으로 연결한다.
  // 과거 세션은 원래 날짜에 남아 통계와 타임테이블에서 한 번만 집계된다.
  function makeCarryPlan(plan,tom,sourceData){
    const actual=recordedPlans(sourceData).find(p=>String(p.id)===String(plan.id))||plan;
    const {totalMinutes,sessions,planRating,failReason,deleteReason,deletedAt,previousStatus,...rest}=plan;
    const history=[...(plan.carryHistory||[])];
    history.push({
      sourcePlanId:plan.id,date:plan.date,
      sessions:(actual.sessions||[]).map(x=>({...x})),
      minutes:Number(actual.totalMinutes)||0,
      actualQty:plan.actualQty??null,
      planRating:planRating??null,
      status:plan.status
    });
    return {...rest,id:plan.id+"_m_"+tom,date:tom,status:"todo",
      rootId:resolvePlanRoot(plan),carryHistory:history,
      // 현재 날짜에 새로 측정하는 시간은 0부터 시작해 과거 공부시간의 이중 집계를 방지한다.
      sessions:[],totalMinutes:0,
      // 부분 수행량은 목표 누적 진도로 이어진다.
      actualQty:plan.actualQty??null,
      // 완료 평가 별점은 지난 시도의 기록으로 보존하고 새 시도는 별도로 평가한다.
      planRating:null,
      note:"[이월] "+plan.content.slice(0,30)};
  }
  function setStatus(id,status,failReason,extraPatch={}){
    if(activeTimer&&String(activeTimer.planId)===String(id)&&status!=="todo"){alert("기존 실행 중인 타이머를 먼저 종료·보존해줘.");return;}
    setData(d=>{
      const list=[...(d.plans2||[])];
      const idx=list.findIndex(x=>x.id===id);if(idx<0||isOtherPlan(list[idx])||isOtherMemo(list[idx]))return d;
      const plan={...list[idx],...extraPatch,status};
      if(status==="failed"&&failReason) plan.failReason=failReason;
      list[idx]=plan;
      if(status==="failed"){
        const tom=nextDay(plan.date);
        if(!list.some(p=>p.id===plan.id+"_m_"+tom)){
          list.push(makeCarryPlan(plan,tom,d));
        }
      }
      return {...d,plans2:list};});
  }

  function applyBatchPlanAction(ids,mode,reason){
    const idSet=new Set(ids.map(String));
    if(activeTimer&&idSet.has(String(activeTimer.planId))){ alert("실행 중인 계획이 포함돼 있어. 타이머를 먼저 정지한 뒤 다시 해줘."); return; }
    setData(d=>{
      const list=[...(d.plans2||[])];
      for(const idStr of idSet){
        const idx=list.findIndex(p=>String(p.id)===idStr);
        if(idx<0)continue;
        const original=list[idx];
        if(original.status==="done"||original.status==="deletedLog"||isOtherPlan(original)||isOtherMemo(original))continue;
        if(mode==="deleted"){
          const deletedAt=Date.now();
          const log={
            id:`__deleted__${String(original.id)}__${deletedAt}__${makeRandomId()}`,
            status:"deletedLog",
            date:"0000-00-00",
            originalDate:original.date,
            originalPlanId:original.id,
            rootId:resolvePlanRoot(original),
            archivedPlan:{...original},
            subject:original.subject,
            content:original.content,
            previousStatus:original.status,
            deleteReason:reason||"OTHER",
            deletedAt,
          };
          list.splice(idx,1);
          list.push(log);
          continue;
        }
        const plan={...original,status:"failed",failReason:reason};
        list[idx]=plan;
        const tom=nextDay(plan.date);
        if(!list.some(p=>p.id===plan.id+"_m_"+tom)){
          list.push(makeCarryPlan(plan,tom,d));
        }
      }
      return {...d,plans2:list};
    });
  }


  // 기존 세션 편집은 새 목표 연결 슬롯과 공유된 과목 슬롯을 덮어쓰지 않는다.
  function editSessions(planId,newSessions,baseline){
    setData(d=>{const plans=[...(d.plans2||[])],idx=plans.findIndex(p=>String(p.id)===String(planId));if(idx<0)return d;
      const p=plans[idx],tt={...d.timetable};
      if(isOtherPlan(p)||isOtherMemo(p))return d;
      if(baseline&&!sameValue(p.sessions||[],baseline))return d;
      function slotsOf(session){const result=[];const t=Number(session.startedAt),m=Number(session.minutes);if(!Number.isFinite(t)||!Number.isFinite(m)||m<=0)return result;
        const start=new Date(t);start.setSeconds(0,0);start.setMinutes(Math.floor(start.getMinutes()/10)*10);
        for(let i=0;i<Math.min(144,Math.max(1,Math.round(m/10)));i++){const x=new Date(start.getTime()+i*600000),sd=new Date(x);if(x.getHours()<START_HOUR)sd.setDate(sd.getDate()-1);
          const date=`${sd.getFullYear()}-${String(sd.getMonth()+1).padStart(2,"0")}-${String(sd.getDate()).padStart(2,"0")}`,slot=((x.getHours()*60+x.getMinutes()-START_HOUR*60+1440)%1440)/10;result.push([date,slot]);}return result;}
      const others=new Set(plans.filter(q=>q.id!==p.id&&q.subject===p.subject&&q.status!=="deletedLog").flatMap(q=>(q.sessions||[]).flatMap(slotsOf).map(([dt,i])=>`${dt}:${i}`)));
      const old=(p.sessions||[]).flatMap(slotsOf),fresh=newSessions.flatMap(slotsOf),freshSet=new Set(fresh.map(([dt,i])=>`${dt}:${i}`));
      for(const [dt,i] of old){if(freshSet.has(`${dt}:${i}`)||others.has(`${dt}:${i}`)||tt[dt]?.[i]!==p.subject)continue;const day={...tt[dt]};delete day[i];tt[dt]=day;}
      for(const [dt,i] of fresh){const day={...(tt[dt]||{})};if(day[i]==null)day[i]=p.subject;tt[dt]=day;}
      if(sameValue(p.sessions||[],newSessions))return d;
      plans[idx]={...p,sessions:newSessions,totalMinutes:newSessions.reduce((n,x)=>n+(Number(x.minutes)||0),0)};return {...d,plans2:plans,timetable:tt};
    });
  }
  const showDetail=p=>{if(isOtherPlan(p))editGoal(p);else setDetailId(String(p.id));};
  const editGoal=p=>{setDetailId(null);setBlockEdit(null);setEditPlan(p);setPlanModal("edit");};
  function chooseRecordedBlock(session){setDetailId(null);changeDate(session.date);setMode("edit");const si=Math.round((session.startedAt-slotTime(session.date,0))/600000);openBlock(si,session.date);}
  const miniButton={border:"1px solid #D8C8B6",background:"#FFFCF7",color:"#735B47",borderRadius:7,padding:"5px 9px",fontSize:"0.75rem",cursor:"pointer",fontWeight:700};
  const expected=dayPlans.reduce((n,p)=>n+(Number(p.expectedMinutes)||0),0);
  const summaryTime=m=>`${Math.floor(m/60)}h ${m%60}m`;
  return (
    <div>
      <div style={{display:"flex",alignItems:"center",gap:6,flexWrap:"wrap",marginBottom:10}}>
        <input type="date" value={date} onChange={e=>changeDate(e.target.value)} style={{...inp,width:"auto",padding:"6px 8px"}}/>
        <button style={miniButton} onClick={()=>changeDate(studyDayStr())}>오늘</button>
        <span style={{marginLeft:"auto",fontSize:"0.75rem",color:"#927C65"}}>10분 단위 기록</span>
      </div>
      <div style={{display:"grid",gridTemplateColumns:"repeat(3,minmax(0,1fr))",gap:6,marginBottom:10}}>
        {[["예상 시간",summaryTime(expected)],["실제 공부",summaryTime(totalMins)],["완료 목표",`${dayPlans.filter(p=>p.status==="done").length} / ${dayPlans.length}`]].map(([label,val])=><div key={label} style={{background:"#FFFCF7",border:"1px solid #E3D6C6",borderRadius:10,padding:"7px 9px",minWidth:0}}><div style={{fontSize:"0.66rem",color:"#927C65"}}>{label}</div><strong style={{color:"#735B47",fontSize:"1rem"}}>{val}</strong></div>)}
      </div>
      <div className="schedule-grid" style={{display:"grid",gap:10,alignItems:"start"}}>
        <div style={{minWidth:0}}>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:5,flexWrap:"wrap",marginBottom:5}}>
            <div style={{display:"flex",gap:3}}>{[["day","일간"],["week","주간"],["month","월간"]].map(([v,l])=><button key={v} style={{...miniButton,background:planView===v?"#EBDCC8":"#FFFCF7"}} onClick={()=>setPlanView(v)}>{l}</button>)}</div>
            {planView==="day"&&<div style={{display:"flex",gap:4}}><button style={miniButton} disabled={!batchEligiblePlans.length} onClick={()=>setBatchReviewOpen(true)}>일괄 정리 ({batchEligiblePlans.length})</button><button style={{...miniButton,background:"#A17C59",color:"white"}} onClick={()=>{setEditPlan(null);setPlanModal("add");}}>+ 목표</button></div>}
          </div>
          {planView==="day"&&<div style={{display:"flex",alignItems:"center",gap:4,flexWrap:"wrap",marginBottom:5}}>
            <button type="button" style={miniButton} disabled={!dayPlans.length} onClick={()=>copyGoals(dayPlans)}>하루 목표 복사 ({dayPlans.length})</button>
            <button type="button" style={miniButton} disabled={!goalClipboard?.goals.length||!!pastePending} onClick={()=>pasteGoals()} >붙여넣기{goalClipboard?.goals.length?` (${goalClipboard.goals.length})`:""}</button>
            {goalClipboard&&<span style={{fontSize:"0.65rem",color:"#826D58"}}>{goalClipboard.sourceDate} 복사본 · {date}에 붙여넣기</span>}
            <span style={{fontSize:"0.6rem",color:"#927C65",marginLeft:"auto"}}>복사 v2</span>
            {clipboardNotice&&<div role="status" style={{width:"100%",fontSize:"0.67rem",color:"#59734A"}}>{clipboardNotice}</div>}
          </div>}
          {planView==="day"&&<div style={{background:"#FFFCF7",border:"1px solid #E3D6C6",borderRadius:10,padding:3}}>
            {!dayPlans.length&&<div style={{padding:12,fontSize:"0.8rem",color:"#927C65"}}>목표를 추가하고 바로 색칠할 수 있어.</div>}
            {dayPlans.map(p=>{const id=String(p.id),c=SUBJECT_COLORS[p.subject]||SUBJECT_COLORS["기타"],active=String(selected?.id)===id,stat=measuredMap.get(id)||p,qty=p.targetQty!=null?`${p.actualQty??0}/${p.targetQty}${p.activity==="문제 풀이"?"문제":"쪽"}`:p.actualQty!=null?`${p.actualQty}${p.activity==="문제 풀이"?"문제":"쪽"}`:"";
              return <div key={id} id={`goal-row-${id}`} style={{display:"flex",alignItems:"center",gap:4,minHeight:42,padding:"2px 3px",borderRadius:7,background:active?"#EBDFCD":"transparent",border:active?"1px solid #B69B7D":"1px solid transparent"}}>
                <button aria-label={p.status==="done"?"완료된 목표":"목표 완료 평가"} title={p.status==="failed"?"이월됨":p.status==="done"?"완료됨":"완료 평가"} onClick={()=>p.status==="todo"?setRateId(id):showDetail(p)} style={{border:"1px solid #D2BFA9",borderRadius:6,width:26,height:30,flexShrink:0,background:p.status==="done"?"#D6E2C7":"#FFFCF7",color:p.status==="failed"?"#A64444":"#59734A",cursor:"pointer"}}>{p.status==="done"?"✓":p.status==="failed"?"↪":"○"}</button>
                <button onClick={()=>choosePlan(p)} aria-pressed={active} title={`${p.subject} · ${p.content}`} style={{flex:1,minWidth:0,border:0,background:"transparent",textAlign:"left",display:"flex",alignItems:"center",gap:5,padding:0,cursor:"pointer",color:"#604B39"}}>
                  <span style={{fontSize:"0.61rem",background:c.bg,color:c.text,borderRadius:4,padding:"5px 3px",fontWeight:800,flexShrink:0}}>{codeOf(p)}</span>
                  <span style={{flex:1,minWidth:0}}><span style={{display:"block",fontSize:"0.78rem",fontWeight:700,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{p.content}</span><span style={{display:"block",fontSize:"0.64rem",color:"#826D58",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{p.subject}{qty?` · ${qty}`:""}{p.planRating?` · ★${p.planRating}`:""}{p.failReason?` · ${FAIL_REASONS[p.failReason]?.label||p.failReason}`:p.status==="failed"?" · 사유 미분류":""}</span></span>
                  <span style={{fontSize:"0.68rem",fontWeight:700,fontVariantNumeric:"tabular-nums",flexShrink:0}}>{stat.totalMinutes||0}/{p.expectedMinutes??"—"}분</span>
                </button>
                <button type="button" aria-label="이 목표 복사" title="이 목표 복사" onClick={()=>copyGoals([p],p.date)} style={{...miniButton,padding:"4px 5px",background:"transparent",border:0,fontSize:"0.67rem",flexShrink:0}}>복사</button>
                <button aria-label="목표 상세 및 수정" onClick={()=>showDetail(p)} style={{...miniButton,padding:"4px 6px",border:"none",background:"transparent",fontSize:"1rem"}}>···</button>
              </div>;
            })}
          </div>}
          {planView==="day"&&<div style={{marginTop:8,background:"#FFFCF7",border:"1px solid #E3D6C6",borderRadius:10,padding:6}}>
            <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:5,marginBottom:dayMemos.length?3:0}}><strong style={{color:"#735B47",fontSize:"0.76rem"}}>기타 · 오늘 할 일 메모</strong><button style={miniButton} onClick={()=>{setEditPlan(null);setPlanModal("memo");}}>+ 메모</button></div>
            {dayMemos.map(p=><div key={p.id} style={{display:"flex",alignItems:"center",gap:5,minHeight:34,borderTop:"1px solid #F0E7DA",padding:"3px 1px"}}>
              <button title="메모 수정" onClick={()=>editGoal(p)} style={{flex:1,minWidth:0,textAlign:"left",background:"none",border:0,color:"#604B39",fontSize:"0.78rem",whiteSpace:"pre-wrap",overflowWrap:"anywhere",cursor:"pointer",padding:"3px 2px"}}>{p.content}</button>
              <button aria-label="메모 삭제" style={{...miniButton,border:0,background:"transparent",padding:"4px 7px"}} onClick={()=>{if(confirm("이 메모를 삭제할까?"))deletePlan(p.id,"OTHER");}}>×</button>
            </div>)}
          </div>}
          {planView==="week"&&(()=>{
            const dt=new Date(date);
            const day=dt.getDay();
            const mon=new Date(dt); mon.setDate(dt.getDate()-(day===0?6:day-1));
            const weekDates=Array.from({length:7},(_,i)=>{const x=new Date(mon);x.setDate(mon.getDate()+i);return x.toISOString().slice(0,10);});
            const DAY_KO=["월","화","수","목","금","토","일"];
            const weekPlans=(data.plans2||[]).filter(p=>weekDates.includes(p.date)&&p.status!=="deletedLog"&&!isOtherMemo(p));
            return (
              <div>
                <div style={{color:"#826D58",fontSize:"0.72rem",marginBottom:8}}>
                  이번 주 계획 <span style={{color:"#A17C59",fontWeight:700}}>{weekPlans.length}개</span>
                  <span style={{color:"#22c55e",marginLeft:6}}>✅{weekPlans.filter(p=>p.status==="done").length}</span>
                  <span style={{color:"#ef4444",marginLeft:4}}>❌{weekPlans.filter(p=>p.status==="failed").length}</span>
                </div>
                {weekDates.map((wd,i)=>{
                  const wp=weekPlans.filter(p=>p.date===wd);
                  if(wp.length===0)return null;
                  return (
                    <div key={wd} style={{marginBottom:10}}>
                      <div onClick={()=>{changeDate(wd);setPlanView("day");}} style={{cursor:"pointer",color:wd===todayStr()?"#A17C59":"#806D5C",fontSize:"0.72rem",fontFamily:"'JetBrains Mono',monospace",marginBottom:5}}>
                        {DAY_KO[i]} · {wd.slice(5)}
                      </div>
                      {wp.map(p=>isOtherPlan(p)?<div key={p.id} style={{fontSize:"0.78rem",color:"#604B39",padding:"5px 0"}}>기타 메모 · {p.content}</div>:<PlanCard key={p.id} plan={p} onStatus={setStatus} onEdit={p=>{setEditPlan(p);setPlanModal("edit");}} onDelete={deletePlan}
                        activeTimer={activeTimer} onStopTimer={onStopTimer} measured={measuredMap.get(String(p.id))} onChooseBlock={chooseRecordedBlock}
                        onEditSessions={editSessions}/>)}
                    </div>
                  );
                })}
                {weekPlans.length===0&&<div style={{color:"#8D7966",fontSize:"0.8rem",textAlign:"center",padding:"2rem 0"}}>이번 주 계획 없음</div>}
              </div>
            );
          })()}

          {planView==="month"&&(()=>{
            const ym=date.slice(0,7);
            const monthPlans=(data.plans2||[]).filter(p=>p.date.startsWith(ym)&&p.status!=="deletedLog"&&!isOtherMemo(p));
            const bySubj={};
            for(const p of monthPlans){bySubj[p.subject]=(bySubj[p.subject]||0)+1;}
            const done=monthPlans.filter(p=>p.status==="done").length;
            const failed=monthPlans.filter(p=>p.status==="failed").length;
            const uniqueCount=new Set(monthPlans.map(resolvePlanRoot)).size;
            const rate=uniqueCount>0?Math.round((done/uniqueCount)*100):0;
            return (
              <div>
                <div style={{display:"flex",gap:14,flexWrap:"wrap",marginBottom:"1rem",background:"#FFFCF7",border:"1px solid #E3D6C6",borderRadius:10,padding:"0.8rem"}}>
                  {[["고유 계획",uniqueCount,"#806D5C"],["완료",done,"#22c55e"],["실패",failed,"#ef4444"],["달성률",rate+"%","#f59e0b"]].map(([l,v,c])=>(
                    <div key={l} style={{textAlign:"center"}}>
                      <div style={{color:c,fontSize:"1.1rem",fontWeight:800,fontFamily:"'JetBrains Mono',monospace"}}>{v}</div>
                      <div style={{color:"#826D58",fontSize:"0.62rem"}}>{l}</div>
                    </div>
                  ))}
                </div>
                {monthPlans.length!==uniqueCount&&(
                  <div style={{color:"#826D58",fontSize:"0.66rem",marginBottom:"0.8rem"}}>(이월 포함 총 시도 {monthPlans.length}회)</div>
                )}
                <div style={{color:"#826D58",fontSize:"0.7rem",marginBottom:8}}>과목별 계획 수</div>
                {Object.entries(bySubj).sort((a,b)=>b[1]-a[1]).map(([s,cnt])=>(
                  <div key={s} style={{display:"flex",justifyContent:"space-between",padding:"0.4rem 0",borderBottom:"1px solid #F7F1E8"}}>
                    <span style={{color:SUBJECT_COLORS[s]?.text||"#8A6649",fontSize:"0.8rem",fontWeight:700}}>{s}</span>
                    <span style={{color:"#826D58",fontSize:"0.78rem",fontFamily:"'JetBrains Mono',monospace"}}>{cnt}개</span>
                  </div>
                ))}
                {monthPlans.length===0&&<div style={{color:"#8D7966",fontSize:"0.8rem",textAlign:"center",padding:"2rem 0"}}>이번 달 계획 없음</div>}
              </div>
            );
          })()}
        </div>
      </div>

      <div style={{marginTop:10}}>
        <div className="paint-toolbar" style={{position:"sticky",top:0,zIndex:20,background:"#F5EFE5",padding:"6px 0",borderBottom:"1px solid #E3D6C6"}}>
          <div style={{display:"flex",alignItems:"center",gap:5,flexWrap:"wrap",marginBottom:5}}>
            <strong style={{color:"#735B47",fontSize:"0.85rem",marginRight:"auto"}}>타임테이블</strong>
            {[["paint","색칠"],["edit","수정"],["erase","지우기"]].map(([v,l])=><button key={v} onClick={()=>setMode(v)} style={{...miniButton,background:mode===v?"#EBDCC8":"#FFFCF7"}}>{l}</button>)}
            <button onClick={undo} disabled={!undoStack.length} style={miniButton} title="직전 색칠/수정 취소">↶</button><button onClick={clearDay} style={miniButton}>초기화</button>
          </div>
          <div style={{display:"flex",gap:5,alignItems:"center",minWidth:0}}>
            <select aria-label="색칠할 목표 선택" value={selected?`p:${selected.id}`:paintSubject?`s:${paintSubject}`:""} onChange={e=>{const v=e.target.value;if(v.startsWith("p:")){setSelectedId(v.slice(2));setPaintSubject("");}else{setSelectedId(null);setPaintSubject(v.slice(2));}setMode("paint");}} style={{...inp,flex:1,minWidth:0,padding:"6px 8px",fontSize:"0.77rem"}}>
              <option value="" disabled>목표 또는 과목 선택</option><optgroup label="오늘의 목표">{dayPlans.map(p=><option key={p.id} value={`p:${p.id}`}>{codeOf(p)} · {p.subject} · {p.content}</option>)}</optgroup>
              <optgroup label="계획 외 공부 / 미집계">{[...STUDY_SUBJECTS,FILLER_SLOT].map(sub=><option key={sub} value={`s:${sub}`}>{sub}{sub===FILLER_SLOT?" (공부시간 제외)":" · 계획 외"}</option>)}</optgroup>
            </select>
            <button type="button" aria-pressed={mode==="paint"&&paintSubject===FILLER_SLOT} title="공부 시간에 포함하지 않는 회색 기록" onClick={()=>{setSelectedId(null);setPaintSubject(FILLER_SLOT);setMode("paint");}} style={{...miniButton,flexShrink:0,background:mode==="paint"&&paintSubject===FILLER_SLOT?FILLER_COLOR.bg:"#FFFCF7",color:FILLER_COLOR.text,border:mode==="paint"&&paintSubject===FILLER_SLOT?"1px solid #514E49":"1px solid #D8C8B6"}}>미집계</button>
            {selected&&<button style={miniButton} onClick={()=>showDetail(selected)}>목표 상세</button>}
          </div>
          {dayPlans.length>0&&<div style={{display:"flex",gap:4,overflowX:"auto",padding:"4px 0 2px",scrollbarWidth:"thin"}}>{dayPlans.map(p=>{const c=SUBJECT_COLORS[p.subject]||SUBJECT_COLORS["기타"],active=String(selected?.id)===String(p.id);return <button key={p.id} onClick={()=>choosePlan(p)} aria-pressed={active} title={`${p.subject} · ${p.content}`} style={{flexShrink:0,maxWidth:152,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap",border:`1px solid ${active?"#735B47":"transparent"}`,borderRadius:6,background:c.bg,color:c.text,padding:"5px 7px",fontSize:"0.68rem",fontWeight:700,cursor:"pointer"}}>{codeOf(p)} {p.content}</button>;})}</div>}
          <div style={{fontSize:"0.66rem",color:"#927C65",marginTop:4}}>{mode==="edit"?"기록 블록을 누르면 구간·목표를 수정할 수 있어.":mode==="erase"?"지울 칸을 누르거나 드래그해.":paintSubject===FILLER_SLOT?"미집계 선택됨 · 회색으로 칠해지며 공부 시간에서 제외돼.":"선택한 목표로 실제 공부한 칸을 누르거나 드래그해. 스크롤은 왼쪽 시각 영역에서."}</div>
        </div>
        <div style={{background:"#FFFCF7",border:"1px solid #E3D6C6",borderRadius:10,overflow:"hidden",userSelect:"none"}}>
          <div style={{display:"grid",gridTemplateColumns:"44px repeat(6,minmax(0,1fr))",borderBottom:"1px solid #E3D6C6",color:"#927C65",fontSize:"0.65rem",textAlign:"center",padding:"5px 0"}}><span/>{Array.from({length:6},(_,i)=><span key={i}>:{String(i*10).padStart(2,"0")}</span>)}</div>
          <div onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerEnd} onPointerCancel={()=>{stroke.current=null;setPreview(null);}} onLostPointerCapture={()=>{if(stroke.current){stroke.current=null;setPreview(null);}}}>
            {hours.map((h,hi)=><div key={hi} style={{display:"grid",gridTemplateColumns:"44px minmax(0,1fr)",borderBottom:"1px solid #E9DFD2"}}>
              <div style={{display:"flex",alignItems:"center",justifyContent:"center",color:"#927C65",fontSize:"0.68rem",touchAction:"pan-y"}}>{String(h).padStart(2,"0")}시</div>
              <div style={{position:"relative",display:"grid",gridTemplateColumns:"repeat(6,minmax(0,1fr))",minHeight:38,touchAction:"none"}}>
                {Array.from({length:6},(_,mi)=>{const si=hi*6+mi,v=displaySlots[si],sub=slotSubject(v,metadata);const c=sub===FILLER_SLOT?FILLER_COLOR:SUBJECT_COLORS[sub];return <button type="button" key={mi} data-study-slot={si} aria-label={`${slotLabel(si)} ${sub||"빈 칸"}`} onKeyDown={e=>{if(e.key!=="Enter"&&e.key!==" ")return;e.preventDefault();if(mode==="edit")openBlock(si);else if(mode==="erase"||selected||(paintSubject&&paintSubject!==MEMO_SUBJECT))applyPatch(date,{[si]:mode==="erase"?emptySlot():selected?slotForPlan(selected):{kind:"subject",subject:paintSubject}});}} style={{background:c?.bg||"#FFFCF7",border:"none",borderLeft:"1px solid #E9DFD2",padding:0,minWidth:0,cursor:mode==="edit"?"pointer":"crosshair",touchAction:"none"}}/>;})}
                {Array.from({length:6},(_,mi)=>mi).filter(mi=>mi===0||slotKey(displaySlots[hi*6+mi])!==slotKey(displaySlots[hi*6+mi-1])).map(mi=>{const si=hi*6+mi,v=displaySlots[si],sub=slotSubject(v,metadata);if(!sub)return null;let end=mi+1;while(end<6&&slotKey(displaySlots[hi*6+end])===slotKey(v))end++;const span=end-mi,id=slotPlanId(v),p=metadata.get(id),code=id?(codes.get(String(p?resolvePlanRoot(p):v.rootId??id))||goalCode(v.rootId??id)):null,name=p?.content||v?.content||sub,c=sub===FILLER_SLOT?FILLER_COLOR:SUBJECT_COLORS[sub]||SUBJECT_COLORS["기타"],highlight=(id&&(id===String(selected?.id)||id===selectedId))||(sub===FILLER_SLOT&&mode==="paint"&&paintSubject===FILLER_SLOT);
                  return <div key={mi} style={{position:"absolute",left:`${mi/6*100}%`,width:`${span/6*100}%`,top:1,bottom:1,pointerEvents:"none",borderRadius:5,border:highlight?"2px solid #735B47":"1px solid #FFFFFF90",background:c.bg,color:c.text,padding:span===1?"1px 0":"2px 4px",overflow:"hidden",display:"flex",flexDirection:"column",justifyContent:"center",alignItems:span===1?"center":"stretch"}}>
                    <span style={{fontSize:span===1?"0.57rem":"0.68rem",fontWeight:800,overflow:"hidden",whiteSpace:"nowrap",textOverflow:"ellipsis",maxWidth:"100%"}}>{code?`${code}${span>1?` ${name}`:""}`:sub}</span>
                    {span>1&&<span style={{fontSize:"0.59rem",whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{code?`${sub} · `:""}{span*10}분</span>}
                  </div>;
                })}
              </div>
            </div>)}
          </div>
        </div>
        <div style={{display:"flex",flexWrap:"wrap",gap:5,marginTop:6}}>{Object.entries(subMins).map(([sub,m])=><span key={sub} style={{background:SUBJECT_COLORS[sub]?.light,color:SUBJECT_COLORS[sub]?.text,borderRadius:6,padding:"3px 6px",fontSize:"0.69rem"}}>{sub} {m}분</span>)}{fillerMins>0&&<span style={{background:FILLER_COLOR.light,color:FILLER_COLOR.text,borderRadius:6,padding:"3px 6px",fontSize:"0.69rem"}}>미집계 {fillerMins}분 · 공부 시간 제외</span>}</div>
      </div>
      <div style={{marginTop:12}}><NightNoteCard date={date} note={(data.nightNotes||{})[date]} onSave={text=>setData(d=>({...d,nightNotes:{...(d.nightNotes||{}),[date]:text}}))} onDelete={()=>setData(d=>{const nn={...(d.nightNotes||{})};delete nn[date];return {...d,nightNotes:nn};})}/></div>
      {detailPlan&&<Modal title={`${codeOf(detailPlan)} · 목표 상세`} onClose={()=>setDetailId(null)}>
        <PlanCard key={detailPlan.id} plan={detailPlan} measured={measuredMap.get(String(detailPlan.id))} onChooseBlock={chooseRecordedBlock} onStatus={setStatus} onEdit={editGoal} onDelete={(id,reason)=>{deletePlan(id,reason);setDetailId(null);}} activeTimer={activeTimer} onStopTimer={onStopTimer} onEditSessions={editSessions}/>
        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:5}}>
          <Btn full outline onClick={()=>{copyGoals([detailPlan],detailPlan.date);setDetailId(null);setPlanView("day");}}>이 목표 복사</Btn>
          <Btn full onClick={()=>{if(detailPlan.date!==date)changeDate(detailPlan.date);choosePlan(detailPlan);setDetailId(null);}}>이 목표 색칠하기</Btn>
        </div>
      </Modal>}
      {ratePlan&&<PlanRatingModal plan={ratePlan} onConfirm={(score,qty)=>{setStatus(ratePlan.id,"done",null,{planRating:score,actualQty:qty});setRateId(null);}} onClose={()=>setRateId(null)}/>}
      {blockEdit&&<Modal title="공부 블록 수정" onClose={()=>setBlockEdit(null)}>
        <div style={{color:"#735B47",fontSize:"0.85rem",marginBottom:10}}>{blockEdit.date} · {slotLabel(blockEdit.start)} ~ {slotLabel(blockEdit.end)} · {(blockEdit.end-blockEdit.start)*10}분<br/>{metadata.get(slotPlanId(blockEdit.value))?.content||blockEdit.value?.content||slotSubject(blockEdit.value)}</div>
        <Lbl>연결 목표 / 과목</Lbl><select style={inp} value={blockEdit.choice} onChange={e=>setBlockEdit(b=>({...b,choice:e.target.value}))}>
          {blockEdit.choice===`s:${MEMO_SUBJECT}`&&<option value={blockEdit.choice}>기타 (기존 기록)</option>}
          {blockEdit.choice.startsWith("p:")&&!dayPlans.some(p=>`p:${p.id}`===blockEdit.choice)&&<option value={blockEdit.choice}>{metadata.get(blockEdit.choice.slice(2))?.content||blockEdit.value?.content||"보존된 목표"}</option>}
          <optgroup label="오늘의 목표">{dayPlans.map(p=><option key={p.id} value={`p:${p.id}`}>{codeOf(p)} · {p.subject} · {p.content}</option>)}</optgroup><optgroup label="계획 외 / 미집계">{[...STUDY_SUBJECTS,FILLER_SLOT].map(sub=><option key={sub} value={`s:${sub}`}>{sub}</option>)}</optgroup>
        </select>
        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8,margin:"10px 0"}}>{[["newStart","시작"],["newEnd","종료"]].map(([key,label])=><div key={key}><Lbl>{label}</Lbl><select style={inp} value={blockEdit[key]} onChange={e=>setBlockEdit(b=>({...b,[key]:Number(e.target.value)}))}>{Array.from({length:TOTAL_SLOTS+1},(_,i)=>i).filter(i=>key==="newStart"?i<TOTAL_SLOTS:i>0).map(i=><option key={i} value={i}>{slotLabel(i)}</option>)}</select></div>)}</div>
        <div style={{display:"flex",gap:5,flexWrap:"wrap"}}><Btn onClick={()=>saveBlock()}>구간 저장</Btn><Btn outline color="#A64444" onClick={()=>{if(confirm("이 구간을 지울까?"))saveBlock(true);}}>구간 삭제</Btn>{index.get(slotPlanId(blockEdit.value))&&!isOtherPlan(index.get(slotPlanId(blockEdit.value)))&&<Btn outline onClick={()=>editGoal(index.get(slotPlanId(blockEdit.value)))}>목표 내용 수정</Btn>}</div>
      </Modal>}

      {batchReviewOpen&&(
        <BatchPlanReviewModal date={date} plans={dayPlans} onApply={applyBatchPlanAction} onClose={()=>setBatchReviewOpen(false)}/>
      )}

      {(planModal==="add"||planModal==="edit"||planModal==="memo")&&(
        <PlanForm editData={planModal==="edit"?editPlan:null} defaultDate={date} defaultSubject={planModal==="memo"?MEMO_SUBJECT:undefined}
          onSave={p=>{savePlan(p);setPlanModal(null);setEditPlan(null);}}
          onClose={()=>{setPlanModal(null);setEditPlan(null);}}/>
      )}
    </div>
  );
}

// ── 달력 뷰 ──────────────────────────────────────────────────────────────────
function CalendarView({data,setData,onSelectDate}) {
  const [year,setYear]=useState(new Date().getFullYear());
  const [month,setMonth]=useState(new Date().getMonth());
  const [selectedDay,setSelectedDay]=useState(null); // 상세보기용, null이면 안 보임
  const today=todayStr();
  const MONTH_KO=["1월","2월","3월","4월","5월","6월","7월","8월","9월","10월","11월","12월"];
  const firstDay=new Date(year,month,1).getDay();
  const daysInMonth=new Date(year,month+1,0).getDate();
  const cells=[];
  for(let i=0;i<(firstDay===0?6:firstDay-1);i++)cells.push(null);
  for(let d=1;d<=daysInMonth;d++)cells.push(d);
  function ds(d){return `${year}-${String(month+1).padStart(2,"0")}-${String(d).padStart(2,"0")}`;}
  function prev(){if(month===0){setMonth(11);setYear(y=>y-1);}else setMonth(m=>m-1);setSelectedDay(null);}
  function next(){if(month===11){setMonth(0);setYear(y=>y+1);}else setMonth(m=>m+1);setSelectedDay(null);}

  const monthKey=`${year}-${String(month+1).padStart(2,"0")}`;
  const monthGoalItems=(data.goalItems||[]).filter(g=>g.scope==="month"&&g.scopeKey===monthKey);

  // 이번 달에 걸친 모든 주 목표 모으기 (달 1일~말일 각각의 주차 키를 모아 중복 제거)
  const weekKeysInMonth=[...new Set(Array.from({length:daysInMonth},(_,i)=>getWeekKey(ds(i+1))))];
  const weekGoalGroups=weekKeysInMonth.map(wk=>({
    key:wk,
    items:(data.goalItems||[]).filter(g=>g.scope==="week"&&g.scopeKey===wk)
  })).filter(g=>g.items.length>0);

  const selDateStr = selectedDay ? ds(selectedDay) : null;
  const selDayPlans = selDateStr ? (data.plans2||[]).filter(p=>p.date===selDateStr&&p.status!=="deletedLog") : [];

  return (
    <div>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:"1.1rem"}}>
        <button onClick={prev} style={{background:"none",border:"none",color:"#806D5C",cursor:"pointer",fontSize:"1.2rem",padding:"0.3rem 0.6rem"}}>‹</button>
        <span style={{color:"#604B39",fontWeight:800,fontSize:"1rem"}}>{year}년 {MONTH_KO[month]}</span>
        <button onClick={next} style={{background:"none",border:"none",color:"#806D5C",cursor:"pointer",fontSize:"1.2rem",padding:"0.3rem 0.6rem"}}>›</button>
      </div>

      {/* 이번 달 월간 목표 요약 */}
      {monthGoalItems.length>0 && (
        <div style={{background:"#f59e0b12",border:"1px solid #f59e0b30",borderRadius:10,padding:"0.7rem 0.9rem",marginBottom:8}}>
          <div style={{color:"#f59e0b",fontSize:"0.68rem",fontWeight:800,marginBottom:6}}>
            🏁 이 달의 목표 ({monthGoalItems.filter(g=>g.status==="done").length}/{monthGoalItems.length})
          </div>
          {monthGoalItems.map(g=>(
            <div key={g.id} style={{display:"flex",alignItems:"center",gap:6,padding:"0.2rem 0",fontSize:"0.76rem"}}>
              <span style={{color:g.status==="done"?"#22c55e":"#826D58"}}>{g.status==="done"?"✅":"○"}</span>
              <span style={{color:SUBJECT_COLORS[g.subject]?.text||"#8A6649",fontWeight:700}}>{g.subject}</span>
              <span style={{color:g.status==="done"?"#826D58":"#604B39",textDecoration:g.status==="done"?"line-through":"none"}}>{g.content}</span>
            </div>
          ))}
        </div>
      )}

      {/* 이번 달에 걸친 주간 목표들 */}
      {weekGoalGroups.length>0 && (
        <div style={{background:"#A17C5912",border:"1px solid #A17C5930",borderRadius:10,padding:"0.7rem 0.9rem",marginBottom:12}}>
          <div style={{color:"#A17C59",fontSize:"0.68rem",fontWeight:800,marginBottom:6}}>🎯 이 달의 주간 목표들</div>
          {weekGoalGroups.map(({key,items})=>(
            <div key={key} style={{marginBottom:6}}>
              <div style={{color:"#806D5C",fontSize:"0.66rem",fontFamily:"'JetBrains Mono',monospace",marginBottom:2}}>{key} ({items.filter(g=>g.status==="done").length}/{items.length})</div>
              {items.map(g=>(
                <div key={g.id} style={{display:"flex",alignItems:"center",gap:6,padding:"0.15rem 0",fontSize:"0.75rem"}}>
                  <span style={{color:g.status==="done"?"#22c55e":"#826D58"}}>{g.status==="done"?"✅":"○"}</span>
                  <span style={{color:SUBJECT_COLORS[g.subject]?.text||"#8A6649",fontWeight:700}}>{g.subject}</span>
                  <span style={{color:g.status==="done"?"#826D58":"#604B39",textDecoration:g.status==="done"?"line-through":"none"}}>{g.content}</span>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}

      <div style={{display:"grid",gridTemplateColumns:"repeat(7,1fr)",gap:2,marginBottom:4}}>
        {["월","화","수","목","금","토","일"].map((d,i)=>(
          <div key={d} style={{textAlign:"center",color:i===5?"#B28C69":i===6?"#ef4444":"#826D58",fontSize:"0.68rem",fontWeight:700,padding:"0.25rem 0"}}>{d}</div>
        ))}
      </div>
      <div style={{display:"grid",gridTemplateColumns:"repeat(7,1fr)",gap:2}}>
        {cells.map((d,i)=>{
          if(!d)return <div key={"e"+i}/>;
          const dateStr=ds(d);
          const slots=data.timetable[dateStr]||{};
          const mins=calcMinutes(slots,data);
          const subMins=calcSubjectMinutes(slots,data);
          const topSub=Object.entries(subMins).sort((a,b)=>b[1]-a[1])[0]?.[0];
          const plans=(data.plans2||[]).filter(p=>p.date===dateStr&&p.status!=="deletedLog"&&!isOtherMemo(p));
          const done=plans.filter(p=>p.status==="done").length;
          const failed=plans.filter(p=>p.status==="failed").length;
          const isToday=dateStr===today;
          const c=topSub?SUBJECT_COLORS[topSub]:null;
          return (
            <div key={d} onClick={()=>setSelectedDay(selectedDay===d?null:d)} style={{
              background:isToday?"#EFE1CE":selectedDay===d?"#F2E6D6":"#FFFCF7",
              border:`1px solid ${selectedDay===d?"#A17C59":isToday?"#A17C5950":"#E3D6C6"}`,
              borderRadius:9,padding:"0.4rem 0.25rem",cursor:"pointer",
              minHeight:64,display:"flex",flexDirection:"column",alignItems:"center",gap:2
            }}>
              <span style={{color:isToday?"#A17C59":i%7===6?"#ef4444":i%7===5?"#B28C69":"#806D5C",
                fontSize:"0.78rem",fontWeight:isToday?800:400,fontFamily:"'JetBrains Mono',monospace"}}>{d}</span>
              {mins>0&&<>
                <div style={{width:"80%",height:3,background:c?.bg||"#A17C59",borderRadius:99,opacity:0.8}}/>
                <span style={{color:c?.text||"#8A6649",fontSize:"0.6rem",fontFamily:"'JetBrains Mono',monospace",fontWeight:700}}>
                  {Math.floor(mins/60)}h{mins%60?mins%60+"m":""}
                </span>
              </>}
              {plans.length>0&&<div style={{fontSize:"0.58rem",lineHeight:1}}>
                {done>0&&<span style={{color:"#22c55e"}}>✅{done}</span>}
                {failed>0&&<span style={{color:"#ef4444"}}> ❌{failed}</span>}
                {plans.filter(p=>p.status==="todo").length>0&&<span style={{color:"#A17C59"}}> ·{plans.filter(p=>p.status==="todo").length}</span>}
              </div>}
            </div>
          );
        })}
      </div>

      {/* 선택된 날짜의 일간 계획 상세 */}
      {selectedDay && (
        <div style={{marginTop:10,background:"#FFFCF7",border:"1px solid #E3D6C6",borderRadius:12,padding:"1rem"}}>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:8}}>
            <span style={{color:"#604B39",fontWeight:800,fontSize:"0.85rem"}}>
              {selDateStr} {selDateStr===today?"(오늘)":""}
            </span>
            <button onClick={()=>onSelectDate(selDateStr)} style={{
              background:"#A17C5920",border:"1px solid #A17C5940",borderRadius:7,color:"#AD8A69",
              cursor:"pointer",fontSize:"0.72rem",padding:"0.3rem 0.7rem",fontWeight:700
            }}>타임테이블 열기 →</button>
          </div>
          {selDayPlans.length===0
            ? <div style={{color:"#826D58",fontSize:"0.78rem"}}>이 날 등록된 계획 없음</div>
            : selDayPlans.map(p=>{
                const c=SUBJECT_COLORS[p.subject];
                const statusColor = p.status==="done"?"#22c55e":p.status==="failed"?"#ef4444":"#806D5C";
                const statusLabel = isOtherPlan(p)?"메모":p.status==="done"?"✅ 완료":p.status==="failed"?"❌ 실패":"○ 예정";
                return (
                  <div key={p.id} style={{display:"flex",alignItems:"center",gap:8,padding:"0.3rem 0",fontSize:"0.8rem"}}>
                    <span style={{color:statusColor,fontSize:"0.72rem",flexShrink:0}}>{statusLabel}</span>
                    <span style={{color:c?.text||"#8A6649",fontWeight:700,flexShrink:0}}>{p.subject}</span>
                    <span style={{color:p.status==="done"?"#826D58":"#604B39",textDecoration:p.status==="done"?"line-through":"none"}}>{p.content}</span>
                  </div>
                );
              })
          }
        </div>
      )}

      {/* 월간 통계 */}
      <div style={{marginTop:"1.2rem",background:"#FFFCF7",border:"1px solid #E3D6C6",borderRadius:12,padding:"1rem"}}>
        <div style={{color:"#826D58",fontSize:"0.65rem",textTransform:"uppercase",letterSpacing:"0.07em",marginBottom:10}}>이번 달 누적</div>
        {(()=>{
          const monthSubMins={};
          for(let d=1;d<=daysInMonth;d++){
            const sm=calcSubjectMinutes(data.timetable[ds(d)]||{},data);
            for(const [s,m] of Object.entries(sm))monthSubMins[s]=(monthSubMins[s]||0)+m;
          }
          const total=Object.values(monthSubMins).reduce((a,b)=>a+b,0)||1;
          const sorted=Object.entries(monthSubMins).sort((a,b)=>b[1]-a[1]);
          const mp=(data.plans2||[]).filter(p=>p.date.startsWith(year+"-"+String(month+1).padStart(2,"0"))&&p.status!=="deletedLog"&&!isOtherMemo(p));
          const rate=mp.length>0?Math.round((mp.filter(p=>p.status==="done").length/mp.length)*100):null;
          return <>
            {sorted.slice(0,5).map(([sub,m])=>{
              const c=SUBJECT_COLORS[sub];
              return <div key={sub} style={{marginBottom:7}}>
                <div style={{display:"flex",justifyContent:"space-between",marginBottom:2}}>
                  <span style={{color:c?.text,fontSize:"0.75rem",fontWeight:700}}>{sub}</span>
                  <span style={{color:"#826D58",fontSize:"0.68rem",fontFamily:"'JetBrains Mono',monospace"}}>{Math.floor(m/60)}h {m%60}m</span>
                </div>
                <div style={{height:4,background:"#F7F1E8",borderRadius:99,overflow:"hidden"}}>
                  <div style={{height:"100%",width:`${(m/total)*100}%`,background:c?.bg,borderRadius:99}}/>
                </div>
              </div>;
            })}
            {rate!==null&&<div style={{marginTop:8,color:"#f59e0b",fontSize:"0.75rem",fontWeight:700}}>계획 달성률 {rate}%</div>}
          </>;
        })()}
      </div>
    </div>
  );
}


// ── 계획 외 공부 타이머 ────────────────────────────────────────────────────────
export default function App() {
  // 화면 state와 저장 state를 분리한다. UI에서 일어나는 모든 setData는 아래 래퍼를 통해
  // 항목별 버전/tombstone을 자동 기록한다. 서버/다른 탭에서 병합된 데이터만 setDataRaw를 쓴다.
  const [data,setDataRaw]=useState(()=>ensureSyncMeta(loadFallback(),"local"));
  const dataRef=useRef(data);
  dataRef.current=data;
  const setData=useCallback((update)=>{
    setDataRaw(prev=>{
      const next=typeof update==="function" ? update(prev) : update;
      return stampLocalChanges(prev,next);
    });
  },[]);

  const [tab,setTab]=useState("schedule");
  const [modal,setModal]=useState(null);
  const [editWrong,setEditWrong]=useState(null);
  const [scheduleDate,setScheduleDate]=useState(studyDayStr());
  const [practiceQueue,setPracticeQueue]=useState(null); // array of wrong entries with photo
  const [syncStatus,setSyncStatus]=useState("idle"); // idle | syncing | synced | error | offline
  const cloudTimerRef=useRef(null);
  const initialSyncDone=useRef(false);
  const syncInFlightRef=useRef(null);
  const syncRequestedRef=useRef(false);
  const broadcastRef=useRef(null);

  // ── 계획 실행 타이머 (전역: 탭 이동/새로고침/백그라운드에도 유지) ────────────────
  const TIMER_KEY = "studyos_active_timer";
  const [activeTimer,setActiveTimerRaw]=useState(()=>{
    try { const r=localStorage.getItem(TIMER_KEY); return r?JSON.parse(r):null; } catch { return null; }
  });
  const [timerTick,setTimerTick]=useState(0); // 화면 숫자 갱신용 더미 state

  function setActiveTimer(v){
    setActiveTimerRaw(v);
    try {
      if (v) localStorage.setItem(TIMER_KEY, JSON.stringify(v));
      else localStorage.removeItem(TIMER_KEY);
    } catch {}
  }

  // 1초 간격 갱신 + 탭이 백그라운드에서 돌아왔을 때(visibilitychange) 즉시 갱신
  // (setInterval은 백그라운드 탭에서 브라우저가 느리게 만들지만, Date.now() 기반 계산이라
  //  실제 경과 시간은 항상 정확함 — 화면 숫자만 잠깐 안 움직이다가 복귀 시 바로 맞춰짐)
  useEffect(()=>{
    if(!activeTimer) return;
    const iv=setInterval(()=>setTimerTick(t=>t+1),1000);
    function onVisible(){ if(document.visibilityState==="visible") setTimerTick(t=>t+1); }
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return ()=>{
      clearInterval(iv);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  },[activeTimer]);

  function stopTimer(){
    if(!activeTimer) return;
    const elapsedMs = Date.now()-activeTimer.startedAt;
    const elapsedMin = Math.round(elapsedMs/60000);
    if(elapsedMin>=1){
      // 타이머 시작 시각부터 elapsedMin 분만큼 10분 슬롯을 자동으로 채움
      const startDate=new Date(activeTimer.startedAt);startDate.setSeconds(0,0);startDate.setMinutes(Math.floor(startDate.getMinutes()/10)*10);
      const firstStudyDay=new Date(startDate);if(startDate.getHours()<START_HOUR)firstStudyDay.setDate(firstStudyDay.getDate()-1);
      const fmtDate=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
      const dateStr=fmtDate(firstStudyDay),slotCount=Math.max(1,Math.round(elapsedMin/10));
      if(elapsedMin>1440&&!confirm(`이전 타이머가 ${Math.round(elapsedMin/60)}시간 실행 중이었어. 이 전체 시간 기록을 보존할까?`))return;
      setData(d=>{
        const tt={...d.timetable},changed=new Map();
        for(let i=0;i<slotCount;i++){
          const x=new Date(startDate.getTime()+i*600000),sd=new Date(x);if(x.getHours()<START_HOUR)sd.setDate(sd.getDate()-1);
          const dayDate=fmtDate(sd),si=((x.getHours()*60+x.getMinutes()-START_HOUR*60+1440)%1440)/10;
          if(!changed.has(dayDate))changed.set(dayDate,{...(tt[dayDate]||{})});const day=changed.get(dayDate);
          if(day[si]==null)day[si]=activeTimer.subject;
        }
        for(const [dayDate,day] of changed)tt[dayDate]=day;
        // 계획 타이머라면 해당 계획에 실행 시간을 누적한다.
        // 계획 외 공부(adhoc)는 타임테이블에만 기록해서 기존 계획 데이터에는 손대지 않는다.
        const plans=activeTimer.planId==null ? (d.plans2||[]) : (d.plans2||[]).map(p=>{
          if(p.id!==activeTimer.planId) return p;
          const sessions=[...(p.sessions||[]), { date:dateStr, minutes:elapsedMin, startedAt:activeTimer.startedAt, endedAt:Date.now() }];
          return { ...p, totalMinutes:(p.totalMinutes||0)+elapsedMin, sessions };
        });
        return {...d, timetable:tt, plans2:plans};
      });
    }
    setActiveTimer(null);
  }

  function timerElapsedLabel(){
    if(!activeTimer) return "";
    const sec=Math.floor((Date.now()-activeTimer.startedAt)/1000);
    const h=Math.floor(sec/3600), m=Math.floor((sec%3600)/60), s=sec%60;
    return h>0 ? `${h}:${String(m).padStart(2,"0")}:${String(s).padStart(2,"0")}` : `${m}:${String(s).padStart(2,"0")}`;
  }

  // ── 안전 동기화 엔진 ────────────────────────────────────────────────────────
  // 한 번에 cloud sync는 하나만 실행한다. 실행 중 또 요청되면 끝난 뒤 한 번 더 돌린다.
  // 따라서 오래 걸린 이전 요청이 나중 요청을 뒤늦게 덮어쓰는 race가 없다.
  const syncNow=useCallback(async()=>{
    if(typeof navigator!=="undefined" && navigator.onLine===false){
      setSyncStatus("offline");
      return {ok:false,reason:"offline"};
    }
    if(syncInFlightRef.current){
      syncRequestedRef.current=true;
      return syncInFlightRef.current;
    }

    const task=(async()=>{
      let last={ok:true};
      do{
        syncRequestedRef.current=false;
        setSyncStatus("syncing");

        // 현재 메모리 + 다른 탭이 이미 IDB에 쓴 최신본을 먼저 안전 병합한다.
        let local=await readDurableLocal();
        local=mergeSyncData(local,dataRef.current);
        local=await persistLocalMerged(local);

        const result=await syncDurableWithCloud(local);
        last=result;

        // sync 도중 사용자가 새로 수정했어도 persistLocalMerged가 항목별 버전을 비교하므로
        // 방금 수정한 데이터가 과거 cloud 결과에 의해 사라지지 않는다.
        const finalLocal=await persistLocalMerged(result.data||local);
        if(!sameSnapshot(finalLocal,dataRef.current)) setDataRaw(finalLocal);

        if(!result.ok){
          setSyncStatus((typeof navigator!=="undefined"&&navigator.onLine===false)?"offline":"error");
          return result;
        }
        setSyncStatus("synced");
      }while(syncRequestedRef.current && (typeof navigator==="undefined" || navigator.onLine!==false));
      return last;
    })();

    syncInFlightRef.current=task;
    try { return await task; }
    finally { syncInFlightRef.current=null; }
  },[]);

  // 1) 앱 시작: IndexedDB가 로컬 원본. localStorage는 사진 없는 비상용 fallback.
  //    서버 응답이 늦게 와도 setData로 통째로 교체하지 않고 항상 병합한다.
  useEffect(()=>{
    let cancelled=false;
    (async()=>{
      let local=await readDurableLocal();
      local=await persistLocalMerged(mergeSyncData(local,dataRef.current));
      if(cancelled) return;
      if(!sameSnapshot(local,dataRef.current)) setDataRaw(local);

      initialSyncDone.current=true;
      if(typeof navigator!=="undefined" && navigator.onLine===false){
        setSyncStatus("offline");
        return;
      }
      await syncNow();
    })();
    return ()=>{ cancelled=true; };
  },[syncNow]);

  // 2) 모든 수정은 로컬에 먼저 저장한다.
  //    localStorage 경량본은 동기식으로 먼저 쓰고, 사진 포함 원본은 IndexedDB에 이어서 저장한다.
  //    따라서 cloud 실패/오프라인과 로컬 저장이 완전히 분리된다.
  useEffect(()=>{
    let alive=true;
    saveFallback(data);
    (async()=>{
      const persisted=await persistLocalMerged(data);
      if(!alive) return;
      if(!sameSnapshot(persisted,dataRef.current)){
        setDataRaw(persisted);
        return;
      }
      try { broadcastRef.current?.postMessage({type:"changed",source:SESSION_ID}); } catch {}
    })();

    if(!initialSyncDone.current) return ()=>{ alive=false; };
    if(typeof navigator!=="undefined" && navigator.onLine===false){
      setSyncStatus("offline");
      return ()=>{ alive=false; };
    }

    if(cloudTimerRef.current) clearTimeout(cloudTimerRef.current);
    cloudTimerRef.current=setTimeout(()=>{ syncNow(); },900);
    return ()=>{
      alive=false;
      if(cloudTimerRef.current) clearTimeout(cloudTimerRef.current);
    };
  },[data,syncNow]);

  // 브라우저가 백그라운드/종료로 넘어갈 때 마지막 로컬 상태를 한 번 더 보존한다.
  // cloud 쓰기는 unload 시도하지 않는다(불완전한 네트워크 요청으로 race를 만들지 않기 위해).
  useEffect(()=>{
    try { navigator.storage?.persist?.().catch(()=>{}); } catch {}
    const flushLocal=()=>{
      const snapshot=dataRef.current;
      saveFallback(snapshot);
      persistLocalMerged(snapshot).catch(()=>{});
    };
    const onVisibility=()=>{ if(document.visibilityState==="hidden") flushLocal(); };
    window.addEventListener("pagehide",flushLocal);
    document.addEventListener("visibilitychange",onVisibility);
    return ()=>{
      window.removeEventListener("pagehide",flushLocal);
      document.removeEventListener("visibilitychange",onVisibility);
    };
  },[]);

  // 3) 같은 브라우저에서 탭이 여러 개 열려도 서로 오래된 메모리 state로 덮어쓰지 않는다.
  //    BroadcastChannel은 데이터 자체를 보내지 않고 "IDB 다시 읽어" 신호만 보낸다.
  useEffect(()=>{
    let closed=false;
    let bc=null;
    async function pullLocal(){
      const latest=await readDurableLocal();
      if(closed) return;
      const merged=mergeSyncData(dataRef.current,latest);
      const persisted=await persistLocalMerged(merged);
      if(!sameSnapshot(persisted,dataRef.current)) setDataRaw(persisted);
    }

    if(typeof BroadcastChannel!=="undefined"){
      bc=new BroadcastChannel("studyos-sync-v3");
      broadcastRef.current=bc;
      bc.onmessage=e=>{
        if(e?.data?.source===SESSION_ID) return;
        if(e?.data?.type==="changed") pullLocal();
      };
    }
    function onStorage(e){ if(e.key===STORAGE_KEY) pullLocal(); }
    window.addEventListener("storage",onStorage);
    return ()=>{
      closed=true;
      window.removeEventListener("storage",onStorage);
      try { bc?.close(); } catch {}
      if(broadcastRef.current===bc) broadcastRef.current=null;
    };
  },[]);

  // 4) 네트워크 복귀 시 "현재 메모리를 그냥 업로드"하지 않는다.
  //    반드시 서버 최신본을 먼저 읽고 병합 + CAS 저장한다.
  useEffect(()=>{
    function handleOnline(){ if(initialSyncDone.current) syncNow(); }
    function handleOffline(){
      if(cloudTimerRef.current) clearTimeout(cloudTimerRef.current);
      setSyncStatus("offline");
    }
    function handleFocus(){
      if(initialSyncDone.current && (typeof navigator==="undefined" || navigator.onLine!==false)) syncNow();
    }
    function handleVisible(){ if(document.visibilityState==="visible") handleFocus(); }
    window.addEventListener("online",handleOnline);
    window.addEventListener("offline",handleOffline);
    window.addEventListener("focus",handleFocus);
    document.addEventListener("visibilitychange",handleVisible);
    return ()=>{
      window.removeEventListener("online",handleOnline);
      window.removeEventListener("offline",handleOffline);
      window.removeEventListener("focus",handleFocus);
      document.removeEventListener("visibilitychange",handleVisible);
    };
  },[syncNow]);

  const addWrong=w=>setData(d=>({...d,wrongs:[...d.wrongs,w]}));
  const updateWrong=w=>setData(d=>({...d,wrongs:d.wrongs.map(e=>e.id===w.id?w:e)}));
  const updateWrongCounts=(id,patch)=>setData(d=>({...d,wrongs:d.wrongs.map(e=>e.id===id?{...e,...patch}:e)}));
  const delWrong=id=>setData(d=>({...d,wrongs:d.wrongs.filter(e=>e.id!==id)}));
  const renameFolder=(key,name)=>setData(d=>({...d,folderNames:{...(d.folderNames||{}),[key]:name}}));

  function handlePracticeResult(entry, score) {
    setData(d=>({...d,wrongs:d.wrongs.map(w=>w.id===entry.id?{
      ...w,lastScore:score,lastPracticed:todayStr(),solved:score===5
    }:w)}));
  }

  // 이번 주 통계
  const now=new Date();
  const weekStart=new Date(now);weekStart.setDate(now.getDate()-6);
  let weekMins=0;
  for(let d=new Date(weekStart);d<=now;d.setDate(d.getDate()+1)){
    const ds=d.toISOString().slice(0,10);
    weekMins+=calcMinutes(data.timetable[ds]||{},data);
  }
  const weekWrongs=data.wrongs.filter(w=>new Date(w.date)>=weekStart).length;

  const tabs=[
    {id:"schedule",label:"계획+타임테이블"},
    {id:"goals",label:"목표"},
    {id:"analytics",label:"시간 분석"},
    {id:"calendar",label:"달력"},
    {id:"wrongs",label:`오답 (${data.wrongs.length})`},
    {id:"records",label:"시·일기"},
  ];

  return (
    <div style={{minHeight:"100vh",background:"#F5EFE5"}}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;500;700;800;900&family=JetBrains+Mono:wght@400;700&display=swap');
        *{box-sizing:border-box;margin:0;padding:0;font-family:'Noto Sans KR',sans-serif;}
        .mono{font-family:'JetBrains Mono',monospace;}
        @keyframes pulse{0%,100%{opacity:0.3;transform:scale(0.8)}50%{opacity:1;transform:scale(1)}}
        @keyframes fadeUp{from{opacity:0}to{opacity:1}}
        .fade{animation:fadeUp 0.3s ease forwards;}
        button{transition:opacity 0.12s;}button:hover{opacity:0.82;}
        ::-webkit-scrollbar{width:4px;}::-webkit-scrollbar-thumb{background:#E3D6C6;border-radius:2px;}
        input[type=date]::-webkit-calendar-picker-indicator{filter:invert(0.4);}
        .schedule-grid{grid-template-columns:1fr;}
        button:disabled{opacity:0.5;cursor:not-allowed;}
        .paint-toolbar{position:sticky;top:0;}
      `}</style>

      {/* 헤더 */}
      <header style={{borderBottom:"1px solid #E3D6C6",padding:"1rem 1.5rem",
        display:"flex",justifyContent:"space-between",alignItems:"center",
        position:"relative",top:0,background:"rgba(245,239,229,0.98)",backdropFilter:"blur(16px)",zIndex:100}}>
        <div>
          <div style={{color:"#604B39",fontSize:"1rem",fontWeight:900,fontFamily:"'JetBrains Mono',monospace",letterSpacing:"-0.02em"}}>
            study<span style={{color:"#A17C59"}}> os.</span>
          </div>
          <div style={{color:"#8D7966",fontSize:"0.62rem",marginTop:1,fontFamily:"'JetBrains Mono',monospace",display:"flex",alignItems:"center",gap:5}}>
            하루를 차분히 기록하기
            <span style={{
              display:"inline-flex",alignItems:"center",gap:3,
              color:syncStatus==="syncing"?"#f59e0b":syncStatus==="error"?"#ef4444":syncStatus==="offline"?"#806D5C":"#22c55e"
            }}>
              <span style={{width:5,height:5,borderRadius:"50%",background:"currentColor",display:"inline-block"}}/>
              {syncStatus==="syncing"?"동기화 중":syncStatus==="error"?"동기화 실패 (F12 콘솔 확인)":syncStatus==="offline"?"오프라인 (로컬 저장 중)":"동기화됨"}
            </span>
            {syncStatus==="error"&&(
              <button onClick={()=>{ syncNow(); }} style={{background:"none",border:"1px solid #ef444450",borderRadius:5,color:"#ef4444",cursor:"pointer",fontSize:"0.6rem",padding:"0.05rem 0.4rem"}}>재시도</button>
            )}
          </div>
        </div>
        <div style={{display:"flex",gap:6,flexWrap:"wrap",justifyContent:"flex-end"}}>

          <Btn small color="#ef4444" onClick={()=>{setEditWrong(null);setModal("wrong");}}>오답 등록</Btn>
          <Btn small outline color="#826D58" onClick={()=>setModal("backup")}>백업</Btn>
        </div>
      </header>

      {/* 실행 중인 타이머 바 — 어느 탭에 있든 항상 보임 */}
      {activeTimer&&(()=>{const _=timerTick; const c=SUBJECT_COLORS[activeTimer.subject]; return (
        <div style={{
          position:"sticky",top:64,zIndex:99,
          background:`${c?.bg||"#A17C59"}18`,borderBottom:`1px solid ${c?.bg||"#A17C59"}40`,
          padding:"0.6rem 1.2rem",display:"flex",alignItems:"center",gap:10,flexWrap:"wrap"
        }}>
          <span style={{width:8,height:8,borderRadius:"50%",background:c?.bg||"#A17C59",animation:"pulse 1.5s infinite",flexShrink:0}}/>
          <span style={{color:c?.text||"#8A6649",fontWeight:800,fontSize:"0.82rem"}}>{activeTimer.subject}</span>
          {activeTimer.adhoc&&<span style={{background:"#22c55e18",border:"1px solid #22c55e40",color:"#22c55e",borderRadius:99,padding:"0.08rem 0.45rem",fontSize:"0.64rem",fontWeight:800}}>계획 외</span>}
          <span style={{color:"#806D5C",fontSize:"0.8rem",flex:1,minWidth:0,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{activeTimer.content}</span>
          <span style={{color:c?.bg||"#A17C59",fontSize:"1rem",fontWeight:800,fontFamily:"'JetBrains Mono',monospace",flexShrink:0}}>{timerElapsedLabel()}</span>
          <button onClick={stopTimer} style={{
            background:"#ef4444",border:"none",borderRadius:8,color:"white",cursor:"pointer",
            fontSize:"0.78rem",fontWeight:700,padding:"0.35rem 0.9rem",flexShrink:0
          }}>기존 타이머 종료·보존</button>
        </div>
      );})()}

      <main style={{maxWidth:900,margin:"0 auto",padding:"1.4rem 1rem"}}>

        {/* 리포트 내보내기 버튼 */}
        <div style={{display:"flex",gap:7,marginBottom:"1.2rem",flexWrap:"wrap"}}>
          <button onClick={()=>setModal("report")} style={{
            padding:"0.52rem 1.1rem",borderRadius:9,border:"none",
            background:"linear-gradient(135deg,#A17C59,#B28C69)",
            color:"white",fontWeight:700,fontSize:"0.8rem",cursor:"pointer",
            boxShadow:"0 3px 14px #A17C5935"}}>📋 기간별 리포트 내보내기</button>
        </div>

        {/* 스탯 */}
        <div style={{display:"flex",gap:8,marginBottom:"1.2rem",flexWrap:"wrap"}}>
          {[
            ["이번 주",`${Math.floor(weekMins/60)}h ${weekMins%60}m`,"#A17C59"],
            ["주간 오답",`${weekWrongs}개`,"#ef4444"],
            ["총 오답",`${data.wrongs.length}개`,"#f59e0b"],
          ].map(([l,v,c])=>(
            <div key={l} style={{background:"#FFFCF7",border:"1px solid #E3D6C6",borderRadius:11,padding:"0.8rem 1rem",flex:1,minWidth:100}}>
              <div style={{color:"#826D58",fontSize:"0.62rem",textTransform:"uppercase",letterSpacing:"0.06em",marginBottom:3}}>{l}</div>
              <div style={{color:c,fontSize:"1.4rem",fontWeight:800,fontFamily:"'JetBrains Mono',monospace",lineHeight:1}}>{v}</div>
            </div>
          ))}
        </div>

        {/* 탭 */}
        <div style={{display:"flex",gap:3,background:"#FFFCF7",borderRadius:10,padding:3,border:"1px solid #E3D6C6",marginBottom:"1.2rem"}}>
          {tabs.map(t=>(
            <button key={t.id} onClick={()=>setTab(t.id)} style={{
              flex:1,padding:"0.45rem 0.4rem",borderRadius:7,border:"none",cursor:"pointer",
              background:tab===t.id?"linear-gradient(135deg,#A17C59,#B28C69)":"transparent",
              color:tab===t.id?"white":"#826D58",
              fontSize:"0.78rem",fontWeight:tab===t.id?700:400}}>{t.label}</button>
          ))}
        </div>

        <div className="fade" key={tab}>
          {tab==="schedule"&&<ScheduleView data={data} setData={setData} initDate={scheduleDate}
            activeTimer={activeTimer} onStopTimer={stopTimer}/>}
          {tab==="analytics"&&<StudyAnalytics data={data} setData={setData}/>}
          {tab==="goals"&&<GoalOverview data={data} setData={setData}/>}
          {tab==="calendar"&&<CalendarView data={data} setData={setData} onSelectDate={d=>{setScheduleDate(d);setTab("schedule");}}/>}
          {tab==="records"&&<AnalogRecordsView data={data} setData={setData}/>}
          {tab==="wrongs"&&<WrongFolder wrongs={data.wrongs} onDelete={delWrong} onEdit={w=>{setEditWrong(w);setModal("wrong");}} folderNames={data.folderNames||{}} onRenameFolder={renameFolder}
            onPractice={e=>setPracticeQueue([e])}
            onPracticeGroup={list=>setPracticeQueue(list)}
            onUpdateCounts={updateWrongCounts}
          />}
        </div>
      </main>

      {/* 모달 */}

      {modal==="wrong"&&<WrongForm editData={editWrong} onSave={w=>{editWrong?updateWrong(w):addWrong(w);setModal(null);setEditWrong(null);}} onClose={()=>{setModal(null);setEditWrong(null);}} onDelete={id=>{delWrong(id);setModal(null);setEditWrong(null);}}/>}
      {modal==="backup"&&<BackupModal data={data} onImport={d=>setData(d)} onClose={()=>setModal(null)}/>}
      {modal==="report"&&<ReportExport data={data} onClose={()=>setModal(null)}/>}
      {practiceQueue&&practiceQueue.length>0&&(
        <PracticeMode queue={practiceQueue} onExit={()=>setPracticeQueue(null)} onResult={handlePracticeResult}/>
      )}
    </div>
  );
}
