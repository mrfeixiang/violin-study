import { buildScore, melody } from './build';
import { Score } from './types';

/** Built-in public-domain demo pieces (traditional melodies, scales, and Beethoven). */
export interface Demo {
  id: string;
  title: string;
  description: string;
  make: () => Score;
}

export const DEMOS: Demo[] = [
  {
    id: 'twinkle',
    title: 'Twinkle, Twinkle (traditional, A major)',
    description: 'First-position piece on the A and E strings — the classic first violin tune.',
    make: () =>
      buildScore(
        melody(`
          A4:1 A4:1 E5:1 E5:1 F#5:1 F#5:1 E5:2
          D5:1 D5:1 C#5:1 C#5:1 B4:1 B4:1 A4:2
          E5:1 E5:1 D5:1 D5:1 C#5:1 C#5:1 B4:2
          E5:1 E5:1 D5:1 D5:1 C#5:1 C#5:1 B4:2
          A4:1 A4:1 E5:1 E5:1 F#5:1 F#5:1 E5:2
          D5:1 D5:1 C#5:1 C#5:1 B4:1 B4:1 A4:2`),
        { title: 'Twinkle, Twinkle, Little Star', bpm: 92, timeSig: { num: 4, den: 4 }, keyFifths: 3 },
      ),
  },
  {
    id: 'ode',
    title: 'Ode to Joy (Beethoven, D major)',
    description: 'Stepwise melody across the D and A strings, with a dotted rhythm.',
    make: () =>
      buildScore(
        melody(`
          F#4:1 F#4:1 G4:1 A4:1 A4:1 G4:1 F#4:1 E4:1
          D4:1 D4:1 E4:1 F#4:1 F#4:1.5 E4:0.5 E4:2
          F#4:1 F#4:1 G4:1 A4:1 A4:1 G4:1 F#4:1 E4:1
          D4:1 D4:1 E4:1 F#4:1 E4:1.5 D4:0.5 D4:2
          E4:1 E4:1 F#4:1 D4:1 E4:1 F#4:0.5 G4:0.5 F#4:1 D4:1
          E4:1 F#4:0.5 G4:0.5 F#4:1 E4:1 D4:1 E4:1 A3:2
          F#4:1 F#4:1 G4:1 A4:1 A4:1 G4:1 F#4:1 E4:1
          D4:1 D4:1 E4:1 F#4:1 E4:1.5 D4:0.5 D4:2`),
        { title: 'Ode to Joy (L. v. Beethoven)', bpm: 100, timeSig: { num: 4, den: 4 }, keyFifths: 2 },
      ),
  },
  {
    id: 'scale3',
    title: 'G major scale, 3 octaves',
    description: 'Shows the fingering model shifting positions on the E string (switch to "allow shifting").',
    make: () =>
      buildScore(
        melody(`
          G3:1 A3:1 B3:1 C4:1 D4:1 E4:1 F#4:1 G4:1
          A4:1 B4:1 C5:1 D5:1 E5:1 F#5:1 G5:1 A5:1
          B5:1 C6:1 D6:1 E6:1 F#6:1 G6:3 r:1
          G6:1 F#6:1 E6:1 D6:1 C6:1 B5:1 A5:1 G5:1
          F#5:1 E5:1 D5:1 C5:1 B4:1 A4:1 G4:1 F#4:1
          E4:1 D4:1 C4:1 B3:1 A3:1 G3:3`),
        { title: 'G major scale — 3 octaves', bpm: 80, timeSig: { num: 4, den: 4 }, keyFifths: 1 },
      ),
  },
  {
    id: 'minuet',
    title: 'Minuet in G (Petzold, opening, 3/4)',
    description: 'Baroque dance in 3/4 with eighth notes — bowing on the downbeat matters here.',
    make: () =>
      buildScore(
        melody(`
          D5:1 G4:0.5 A4:0.5 B4:0.5 C5:0.5
          D5:1 G4:1 G4:1
          E5:1 C5:0.5 D5:0.5 E5:0.5 F#5:0.5
          G5:1 G4:1 G4:1
          C5:1 D5:0.5 C5:0.5 B4:0.5 A4:0.5
          B4:1 C5:0.5 B4:0.5 A4:0.5 G4:0.5
          F#4:1 G4:0.5 A4:0.5 B4:0.5 G4:0.5
          A4:3`),
        { title: 'Minuet in G (C. Petzold)', bpm: 110, timeSig: { num: 3, den: 4 }, keyFifths: 1 },
      ),
  },
];
