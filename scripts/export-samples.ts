/** Writes sample practice sheets (docs/sample-*.html) and a demo MIDI file for each built-in piece. */
import { writeFileSync, mkdirSync } from 'node:fs';
import { computeBowing } from '../src/bowing/bowing';
import { FIRST_POSITION_CONFIG, SHIFTING_CONFIG, solveFingering } from '../src/fingering/model';
import { DEMOS } from '../src/music/demos';
import { writeMidi } from '../src/music/midi';
import { buildPrintHtml } from '../src/ui/print';

mkdirSync('docs', { recursive: true });
mkdirSync('samples', { recursive: true });
for (const d of DEMOS) {
  const s = d.make();
  const cfg = d.id === 'scale3' ? { ...SHIFTING_CONFIG, maxPosition: 5 } : FIRST_POSITION_CONFIG;
  const f = solveFingering(s.notes, cfg).steps.map((x) => x.candidate);
  writeFileSync(`docs/sample-${d.id}.html`, buildPrintHtml(s, f, computeBowing(s), cfg, 75));
  writeFileSync(`samples/${d.id}.mid`, writeMidi(s.notes, s.bpm, 480, s.timeSig, s.keyFifths));
  console.log('wrote', d.id);
}
