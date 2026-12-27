/** The cards at the side for a person, a room and a reception desk. */
import { ROOMS } from '../core/catalog';
import type { Check, GameState, Person, Room, StaffRole } from '../core/types';
import { hasStaff, isOpen, machineOf, roomLabel, toFind, wears } from './facts';
import { I, stars } from './icons';
import type { Html } from './screens';
import { LAB_FAME, MOOD, STAFF, STAGE, VISIT, about, doing, personName, whyBubble, whySad } from './texts';

const byId = (s: GameState, id: number | null): Person | undefined => (id === null ? undefined : s.people.find((p) => p.id === id));
const pct = (v: number): number => Math.round(Math.min(Math.max(v || 0, 0), 1) * 20) * 5;
const meter = (name: string, v: number, tone: string): string => `<div class="bt-meter ${tone}" role="meter" aria-label="${name}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${v}"><i style="width:${Math.max(v, 4)}%"></i></div>`;
const tone = (v: number): string => (v > 60 ? 'good' : v > 30 ? 'mid' : 'low');

/** the stops of a visit, and in words which one it is now */
function visit(p: Person): string {
  if (!p.stage || p.kind !== 'patient' || (p.activity === 'leaving' && p.stage !== 'done')) return '';
  const stops = p.stage === 'scan' ? [...VISIT.slice(0, 2), ['scan', 'Σαρωτής'] as (typeof VISIT)[number], VISIT[2]] : VISIT;
  const at = p.stage === 'done' ? stops.length : stops.findIndex(([k]) => k === p.stage);
  return `<ol class="bt-visit">${stops.map(([, n], i) => `<li class="${i < at ? 'done' : i === at ? 'now' : ''}"${i === at ? ' aria-current="step"' : ''}><i>${i < at ? I.ok : i + 1}</i>${n}</li>`).join('')}</ol><p class="bt-stage">${STAGE[p.stage]}</p>`;
}

export function personCard({ btn, pic }: Html, s: GameState, p: Person, following: boolean, close: string): string {
  const staff = p.kind === 'staff', v = pct(p.patience), e = pct(p.energy ?? 1), learned = pct(p.learned ?? 0);
  const sub = p.stage === 'register' || p.stage === 'diagnose' || p.stage === 'scan' ? 'Τι να έχει άραγε;' : p.stage === 'done' ? about(p.look).replace('Έχει', 'Είχε') : about(p.look);
  const state = staff
    ? `${stars(p.skill ?? 1, 'mid')}<div class="bt-facts"><div>${I.energy}<div><span>${e > 60 ? 'Γεμάτη ενέργεια' : e > 30 ? 'Λίγη κούραση' : 'Χρειάζεται ξεκούραση'}</span>${meter('Ενέργεια', e, tone(e))}</div></div>
      ${(p.skill ?? 1) < 3 ? `<div>${I.school}<div><span>${p.activity === 'learning' ? 'Μαθαίνει τώρα' : 'Για το επόμενο αστέρι'}</span>${meter('Μάθηση για το επόμενο αστέρι', learned, 'learn')}</div></div>` : ''}</div>`
    : p.kind === 'vip' ? '' : `<div class="bt-mood">${I[p.mood === 'sad' ? 'angry' : p.mood]}<div><span>${MOOD[p.mood]}</span>${meter('Υπομονή', v, tone(v))}<small>Υπομονή</small></div></div>`;
  return `<div class="bt-panel bt-info${staff ? ' bt-worker' : ''}">${close}<div class="bt-face">${pic(`${p.stage === 'done' ? 'well' : 'look'}:${p.look}`, 'bt-photo')}</div><h2>${personName(p)}</h2><p class="bt-sub">${sub}</p>${whyBubble(whySad(p, s))}${visit(p)}${state}
    <p class="bt-do">${doing(p, s)}</p>${p.sooty && p.activity !== 'leaving' ? '<p class="bt-do">Μουτζουρώθηκε όταν έσκασε το μηχάνημα. Τώρα έχει προτεραιότητα στην ουρά!</p>' : ''}
    ${staff && p.activity !== 'leaving' ? btn('send', `${I.send}<span>Στείλε σε…</span>`, { cls: 'bt-wide bt-go bt-full' }) : ''}
    <div class="bt-row">${btn('follow', `${I.eye}<span>${following ? 'Σταμάτα' : 'Ακολούθησε'}</span>`, { cls: 'bt-wide', on: following })}${staff && p.activity !== 'leaving' ? btn('fire', `${I.x}<span>Αποχαιρέτησε</span>`, { cls: 'bt-wide bt-warn' }) : ''}</div></div>`;
}

/** Choosing a room for somebody without dragging: a list, and the same rooms are lit on the map. */
export function sendCard({ btn, pic }: Html, s: GameState, p: Person, check: (station: number) => Check): string {
  const desks = p.role === 'receptionist' ? s.desks.map((d, i) => { const now = d.itemId === p.deskId, who = byId(s, d.staffId); return btn(`sendto:${d.itemId}`, `${pic('item:reception_desk', 'bt-mini')}<span><b>Ρεσεψιόν${s.desks.length > 1 ? ` ${i + 1}` : ''}</b><small class="${now || who ? '' : 'want'}">${now ? 'Είναι ήδη εδώ' : who ? `Τώρα: ${personName(who)}` : 'Δεν έχει κανέναν'}</small></span>`, { cls: 'bt-sendrow', off: now }); }) : [];
  const rows = desks.concat( s.rooms.map((r) => ({ r, ok: check(r.id).ok })).filter((v) => v.ok).map(({ r }) => {
    const now = r.id === p.roomId, who = byId(s, r.staffId);
    const say = now ? 'Είναι ήδη εδώ' : r.type === 'staffroom' ? 'Για ξεκούραση' : r.type === 'training' ? 'Για μάθημα' : p.role === 'handyman' ? (r.broken ? 'Χάλασε!' : 'Για επισκευή') : who ? `Τώρα: ${personName(who)}` : 'Δεν έχει κανέναν';
    return btn(`sendto:${r.id}`, `${pic(`room:${r.type}`, 'bt-mini')}<span><b>${roomLabel(s, r)}</b><small class="${!now && !who && r.type !== 'staffroom' && r.type !== 'training' ? 'want' : ''}">${say}</small></span>`, { cls: 'bt-sendrow', off: now });
  }));
  return `<div class="bt-panel bt-info bt-send">${btn('send', I.x, { label: 'Άκυρο', cls: 'bt-close' })}<h2>Πού να πάει;</h2><div class="bt-line">${pic(`look:${p.look}`, 'bt-mini')}<b>${personName(p)}</b></div>
    ${rows.length ? `<div class="bt-sendlist">${rows.join('')}</div><p class="bt-tipline">Ή πάτα ένα πράσινο δωμάτιο στον χάρτη</p>` : `<p class="bt-tipline">Δεν υπάρχει ακόμα δωμάτιο γι’ αυτή τη δουλειά. Χτίσε ένα!</p>${btn('tray:rooms', `${I.rooms}<span>Δωμάτια</span>`, { cls: 'bt-wide bt-go bt-full' })}`}</div>`;
}

/** People in line as little portraits. Drag one, or tap it and use the buttons. */
function queue({ btn, pic }: Html, s: GameState, station: number, ids: number[], chosen: number | null): string {
  const q = ids.map((id) => byId(s, id)).filter((x): x is Person => !!x), at = q.findIndex((p) => p.id === chosen), who = q[at];
  return `<div class="bt-queue"><small>Στην ουρά: <b>${q.length}</b></small>${q.length > 1 ? '<small>Σύρε για αλλαγή σειράς</small>' : ''}</div>
    ${q.length ? `<div class="bt-line-up" data-station="${station}">${q.slice(0, 15).map((p, i) => btn(`q:${p.id}`, `${pic(`look:${p.look}`, 'bt-dot')}<i>${i + 1}</i>`, { cls: `bt-inline ${p.mood}${p.urgent ? ' urgent' : ''}`, on: p.id === chosen, label: `${personName(p)}, ${i + 1}ος στην ουρά, ${MOOD[p.mood]}${p.urgent ? ', επείγον' : ''}` })).join('')}${q.length > 15 ? `<small>+${q.length - 15}</small>` : ''}</div>` : ''}
    ${who ? `<div class="bt-qtools" role="group" aria-label="${personName(who)}">${btn('qmove:first', I.first, { label: 'Πρώτος στην ουρά', off: at === 0 })}${btn('qmove:up', I.back, { label: 'Μία θέση μπροστά', off: at === 0 })}${btn('qmove:down', I.next, { label: 'Μία θέση πίσω', off: at === q.length - 1 })}${btn(`who:${who.id}`, I.eye, { label: `Δες: ${personName(who)}` })}</div>` : ''}`;
}

/** who works here, who is being served, who waits: the same for a room and a reception desk */
export function postCard(h: Html, s: GameState, role: StaffRole, station: number, o: { staffId: number | null; patientId: number | null; queue: number[] }, chosen: number | null, closed = false): string {
  const { btn, pic, hire } = h; if (closed) return queue(h, s, station, o.queue, chosen);
  const who = byId(s, o.staffId), pat = byId(s, o.patientId), now = role === 'receptionist' ? 'Γράφεται τώρα' : 'Μέσα τώρα';
  const person = (p: Person, small: string): string => btn(`who:${p.id}`, `${pic(`look:${p.look}`, 'bt-mini')}<span><small>${small}</small><b>${personName(p)}</b></span>${p.kind === 'staff' ? stars(p.skill ?? 1) : ''}`, { cls: 'bt-line bt-linebtn', label: `${small}: ${personName(p)}` });
  return `${who ? person(who, 'Δουλεύει εδώ') : `<div class="bt-line"><span class="bt-mini bt-none">?</span><div><small>Δουλεύει εδώ</small><b class="want">${STAFF[role].need}</b></div></div>${hire(role, 'bt-full')}`}
    ${pat ? person(pat, now) : `<div class="bt-line"><span class="bt-mini bt-none"></span><div><small>${now}</small><b>Κανένας</b></div></div>`}
    ${queue(h, s, station, o.queue, chosen)}`;
}

function machine({ btn, hire }: Html, s: GameState, r: Room): string {
  const name = machineOf(r.type), wear = r.wear ?? 0; if ((!name && !r.broken) || !wears(s)) return '';
  const v = r.broken ? 0 : pct(1 - wear), fixing = s.people.find((p) => p.role === 'handyman' && p.activity !== 'leaving' && p.roomId === r.id), called = !!fixing || (!!s.repairs?.includes(r.id) && hasStaff(s, 'handyman'));
  const say = r.broken ? 'Χάλασε! Το δωμάτιο έκλεισε' : wear >= 0.75 ? 'Καπνίζει! Θέλει επισκευή' : wear >= 0.4 ? 'Θέλει λίγη φροντίδα' : 'Σαν καινούριο';
  return `<div class="bt-machine${r.broken ? ' broken' : wear >= 0.75 ? ' smoking' : ''}"><div>${r.broken || wear >= 0.75 ? I.smoke : I.wrench}<div><b>${name ?? 'Μηχάνημα'}</b><span>${say}</span></div></div>${meter('Κατάσταση μηχανήματος', v, r.broken || wear >= 0.75 ? 'low' : wear >= 0.4 ? 'mid' : 'good')}
    ${called ? `<small class="tip">${fixing?.activity === 'repairing' ? 'Ο επιστάτης το φτιάχνει' : 'Ο επιστάτης έρχεται'}</small>` : !hasStaff(s, 'handyman') ? (r.broken || wear >= 0.4 ? hire('handyman', 'bt-full') : '') : wear >= 0.05 || r.broken ? btn('repair', `${I.wrench}<span>Φώναξε τον επιστάτη</span>`, { cls: `bt-wide bt-full${r.broken || wear >= 0.75 ? ' bt-go' : ''}` }) : ''}</div>`;
}

export function roomCard(h: Html, s: GameState, r: Room, chosen: number | null, close: string): string {
  const { btn, pic } = h, d = ROOMS[r.type], users = (r.users ?? []).map((id) => byId(s, id)).filter((x): x is Person => !!x);
  const line = r.type === 'toilet' ? 'Κανείς αυτή τη στιγμή' : r.type === 'staffroom' ? 'Κανείς δεν ξεκουράζεται τώρα' : 'Κανείς δεν μαθαίνει τώρα';
  const inside = d.staff ? '' : `<div class="bt-users"><small>Εδώ τώρα: <b>${users.length}</b></small>${users.length ? `<div>${users.map((p) => btn(`who:${p.id}`, pic(`look:${p.look}`, 'bt-dot'), { cls: 'bt-whobtn', label: `Δες: ${personName(p)}` })).join('')}</div>` : `<p>${line}</p>`}</div>${r.queue.length ? queue(h, s, r.id, r.queue, chosen) : ''}`;
  const doctor = byId(s, r.staffId), cur = s.research?.current;
  const idea = r.type === 'research' ? `<div class="bt-line">${doctor ? pic(`look:${doctor.look}`, 'bt-mini') : '<span class="bt-mini bt-none">?</span>'}<div><small>Σκέφτεται εδώ</small><b class="${doctor ? '' : 'want'}">${doctor ? personName(doctor) : STAFF.doctor.need}</b></div></div>${doctor ? '' : h.hire('doctor', 'bt-full')}
    ${cur ? `<div class="bt-machine"><div>${I.idea}<div><b>${ROOMS[cur].name}</b><span>Σε λίγο ανοίγει</span></div></div>${meter('Έρευνα', pct(s.research.progress), 'learn')}</div>` : ''}${!toFind(s).some((t) => !isOpen(s, t)) ? `<p class="bt-do">${LAB_FAME}</p>` : btn('lab', `${I.idea}<span>${cur ? 'Δες την έρευνα' : 'Διάλεξε έρευνα'}</span>`, { cls: `bt-wide bt-full${cur ? '' : ' bt-go'}` })}` : '';
  return `<div class="bt-panel bt-info">${close}<h2>${roomLabel(s, r)}</h2>${machine(h, s, r)}${idea || (d.staff ? postCard(h, s, d.staff, r.id, r, chosen, r.broken) : inside)}
    <div class="bt-row">${btn('editroom', `${I.items}<span>Έπιπλα</span>`, { cls: 'bt-wide' })}${btn('resize', `${I.size}<span>Μέγεθος</span>`, { cls: 'bt-wide', label: 'Άλλαξε το μέγεθος' })}</div>${btn('killroom', `${I.demolish}<span>Γκρέμισε</span>`, { cls: 'bt-wide bt-warn bt-full' })}</div>`;
}
