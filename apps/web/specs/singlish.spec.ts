import { singlishToSinhala as si } from '../src/lib/singlish';

const ZWJ = '\u200D';

describe('singlishToSinhala', () => {
  it('writes everyday shop words', () => {
    expect(si('kiri')).toBe('කිරි');
    expect(si('pol')).toBe('පොල්');
    expect(si('haal')).toBe('හාල්');
    expect(si('thel')).toBe('තෙල්');
    expect(si('parippu')).toBe('පරිප්පු');
    expect(si('biththara')).toBe('බිත්තර');
    expect(si('kiripiti')).toBe('කිරිපිටි');
  });

  it('makes vowels long by doubling them', () => {
    expect(si('seeni')).toBe('සීනි');
    expect(si('sini')).toBe('සිනි');
    expect(si('poosaa')).toBe('පූසා');
    expect(si('thei')).toBe('තේ');
    expect(si('thea')).toBe('තේ');
    expect(si('goevaa')).toBe('ගෝවා');
  });

  it('starts words with vowel letters', () => {
    expect(si('ala')).toBe('අල');
    expect(si('aeta')).toBe('ඇට');
    expect(si('inguru')).toBe('ඉඟුරු');
    expect(si('ooraa')).toBe('ඌරා');
    expect(si('eLavaLu')).toBe('එළවළු');
    expect(si('oe')).toBe('ඕ');
  });

  it('uses capitals for ණ, ළ, ඩ and ෂ', () => {
    expect(si('luNu')).toBe('ලුණු');
    expect(si('maaLu')).toBe('මාළු');
    expect(si('kaDala')).toBe('කඩල');
    expect(si('baNDakkaa')).toBe('බණ්ඩක්කා');
    expect(si('Shaempoo')).toBe('ෂැම්පූ');
    expect(si('shrii')).toBe(`ශ්${ZWJ}රී`);
  });

  it('reads other capitals as small letters', () => {
    expect(si('Kiri')).toBe('කිරි');
    expect(si('Ala')).toBe('අල');
    expect(si('Thel')).toBe('තෙල්');
    expect(si('Dhal')).toBe('දල්');
    // A capital L is ළ: start words with small letters.
    expect(si('Lunu')).toBe('ළුනු');
  });

  it('writes ඟ, ඹ, ඳ, ඬ and ං', () => {
    expect(si('amba')).toBe('අඹ');
    expect(si('thaembili')).toBe('තැඹිලි');
    expect(si('kaennda')).toBe('කැඳ');
    expect(si('nnDa')).toBe('ඬ');
    expect(si('kaxkux')).toBe('කංකුං');
  });

  it('joins r and y to the consonant before them', () => {
    expect(si('breD')).toBe(`බ්${ZWJ}රෙඩ්`);
    expect(si('vyaapaara')).toBe(`ව්${ZWJ}යාපාර`);
    expect(si('kaarya')).toBe('කාර්ය');
    expect(si('ayyaa')).toBe('අය්යා');
  });

  it('leaves sizes, numbers, quoted words and Sinhala as typed', () => {
    expect(si('seeni 1kg')).toBe('සීනි 1kg');
    expect(si('"Anchor" kiripiti 400g')).toBe('Anchor කිරිපිටි 400g');
    expect(si('“Anchor” kiripiti')).toBe('Anchor කිරිපිටි');
    // An unclosed quote runs to the end, as while it is being typed.
    expect(si('kiri "Anch')).toBe('කිරි Anch');
    expect(si('seeni (sudu)')).toBe('සීනි (සුදු)');
    expect(si('pol-thel')).toBe('පොල්-තෙල්');
    expect(si('කිරි 1L')).toBe('කිරි 1L');
    expect(si('')).toBe('');
  });

  it('writes standard Unicode', () => {
    const signs = si('kai kau kei koe ko kae kaee');
    expect(signs).toBe('කෛ කෞ කේ කෝ කො කැ කෑ');
    expect(signs).toBe(signs.normalize('NFC'));
  });
});
