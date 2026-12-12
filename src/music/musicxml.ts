/**
 * Basic uncompressed MusicXML (partwise) reader: first part, first voice, pitched notes only.
 * Chords keep the top note; ties are merged; .mxl (zipped) files are not supported.
 */
import { buildScore, RawNote } from './build';
import { Score } from './types';

const STEP_PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

export function musicXmlToScore(xml: string, fallbackTitle = 'MusicXML file'): Score {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error('Could not parse MusicXML');
  if (!doc.getElementsByTagName('score-partwise').length) throw new Error('Only partwise MusicXML is supported');
  const warnings: string[] = [];
  const title =
    doc.querySelector('work > work-title')?.textContent?.trim() ||
    doc.querySelector('movement-title')?.textContent?.trim() ||
    fallbackTitle;

  const parts = doc.getElementsByTagName('part');
  if (!parts.length) throw new Error('No <part> in MusicXML');
  if (parts.length > 1) warnings.push(`Used the first of ${parts.length} parts.`);
  const part = parts[0];

  let divisions = 1;
  let beat = 0; // quarter beats
  let bpm = 0;
  let timeSig: { num: number; den: number } | undefined;
  let keyFifths: number | undefined;
  let pickupBeats = 0;
  const raw: RawNote[] = [];
  let chordDrops = 0;
  let otherVoice = 0;
  const lastByMidiTie = new Map<number, RawNote>();

  const measures = Array.from(part.getElementsByTagName('measure'));
  measures.forEach((m, mi) => {
    const measureStart = beat;
    let lastOnset = beat;
    for (const el of Array.from(m.children)) {
      const tag = el.localName || el.tagName.toLowerCase();
      if (tag === 'attributes') {
        const d = el.querySelector('divisions');
        if (d) divisions = parseFloat(d.textContent || '1');
        const beats = el.querySelector('time > beats');
        const bt = el.querySelector('time > beat-type');
        if (beats && bt && !timeSig) timeSig = { num: parseInt(beats.textContent!, 10), den: parseInt(bt.textContent!, 10) };
        const f = el.querySelector('key > fifths');
        if (f && keyFifths === undefined) keyFifths = parseInt(f.textContent!, 10);
      } else if (tag === 'direction' || tag === 'sound') {
        const s = tag === 'sound' ? el : el.querySelector('sound');
        const t = s?.getAttribute('tempo');
        if (t && !bpm) bpm = parseFloat(t);
      } else if (tag === 'backup') {
        beat -= parseFloat(el.querySelector('duration')?.textContent || '0') / divisions;
      } else if (tag === 'forward') {
        beat += parseFloat(el.querySelector('duration')?.textContent || '0') / divisions;
      } else if (tag === 'note') {
        const voice = el.querySelector('voice')?.textContent ?? '1';
        const isChord = !!el.querySelector('chord');
        const isGrace = !!el.querySelector('grace');
        const dur = parseFloat(el.querySelector('duration')?.textContent || '0') / divisions;
        if (isGrace) continue;
        const onset = isChord ? lastOnset : beat;
        if (!isChord) {
          lastOnset = beat;
          beat += dur;
        }
        if (voice !== '1') {
          otherVoice++;
          continue;
        }
        const p = el.querySelector('pitch');
        if (!p || el.querySelector('rest')) continue;
        const step = p.querySelector('step')?.textContent?.trim() ?? 'C';
        const alter = parseFloat(p.querySelector('alter')?.textContent || '0');
        const oct = parseInt(p.querySelector('octave')?.textContent || '4', 10);
        const midi = (oct + 1) * 12 + STEP_PC[step] + Math.round(alter);
        const tieStop = Array.from(el.querySelectorAll('tie')).some((t) => t.getAttribute('type') === 'stop');
        if (isChord) {
          const prev = raw[raw.length - 1];
          chordDrops++;
          if (prev && Math.abs(prev.startBeat - onset) < 1e-9 && midi > prev.midi) prev.midi = midi;
          continue;
        }
        if (tieStop && lastByMidiTie.has(midi)) {
          lastByMidiTie.get(midi)!.durBeats += dur;
        } else {
          const n = { midi, startBeat: onset, durBeats: dur };
          raw.push(n);
          lastByMidiTie.set(midi, n);
        }
      }
    }
    // Pickup: first measure marked implicit or shorter than the time signature.
    if (mi === 0) {
      const ts = timeSig ?? { num: 4, den: 4 };
      const full = (ts.num * 4) / ts.den;
      const len = beat - measureStart;
      if (m.getAttribute('implicit') === 'yes' || (len > 0 && len < full - 1e-6)) pickupBeats = len;
    }
  });

  if (chordDrops) warnings.push(`${chordDrops} chord/double-stop notes dropped (kept the top voice).`);
  if (otherVoice) warnings.push(`${otherVoice} notes in other voices ignored.`);
  const low = raw.filter((n) => n.midi < 55).length;
  if (low) warnings.push(`${low} note(s) below G3 removed (not playable on violin).`);
  return buildScore(
    raw.filter((n) => n.midi >= 55),
    { title, bpm: bpm || 90, timeSig, keyFifths, pickupBeats, warnings },
  );
}
