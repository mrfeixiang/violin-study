// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { musicXmlToScore } from '../src/music/musicxml';
import { pitch } from '../src/music/build';

const xml = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1">
  <work><work-title>Test tune</work-title></work>
  <part-list><score-part id="P1"><part-name>Violin</part-name></score-part></part-list>
  <part id="P1">
    <measure number="0" implicit="yes">
      <attributes><divisions>2</divisions><key><fifths>1</fifths></key><time><beats>3</beats><beat-type>4</beat-type></time></attributes>
      <direction><sound tempo="96"/></direction>
      <note><pitch><step>D</step><octave>4</octave></pitch><duration>2</duration><voice>1</voice></note>
    </measure>
    <measure number="1">
      <note><pitch><step>G</step><octave>4</octave></pitch><duration>2</duration><voice>1</voice></note>
      <note><chord/><pitch><step>B</step><octave>4</octave></pitch><duration>2</duration><voice>1</voice></note>
      <note><pitch><step>F</step><alter>1</alter><octave>5</octave></pitch><duration>1</duration><voice>1</voice></note>
      <note><rest/><duration>1</duration><voice>1</voice></note>
      <note><pitch><step>A</step><octave>4</octave></pitch><duration>2</duration><voice>1</voice><tie type="start"/></note>
    </measure>
    <measure number="2">
      <note><pitch><step>A</step><octave>4</octave></pitch><duration>6</duration><voice>1</voice><tie type="stop"/></note>
    </measure>
  </part>
</score-partwise>`;

describe('MusicXML input', () => {
  it('reads pitches, rests, chords, ties, pickup, key, time and tempo', () => {
    const s = musicXmlToScore(xml);
    expect(s.title).toBe('Test tune');
    expect(s.bpm).toBe(96);
    expect(s.timeSig).toEqual({ num: 3, den: 4 });
    expect(s.keyFifths).toBe(1);
    expect(s.pickupBeats).toBe(1);
    expect(s.notes.map((n) => n.midi)).toEqual([pitch('D4'), pitch('B4'), pitch('F#5'), pitch('A4')]);
    expect(s.notes.map((n) => n.startBeat)).toEqual([0, 1, 2, 3]);
    expect(s.notes[3].durBeats).toBe(4); // tied over the barline
    expect(s.notes[1].measure).toBe(1);
    expect(s.notes[1].beatInMeasure).toBe(0);
  });
});
