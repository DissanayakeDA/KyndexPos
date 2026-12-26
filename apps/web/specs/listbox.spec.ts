import { revealOption, stepOption } from '../src/lib/listbox';

describe('stepOption', () => {
  it('moves one option at a time and stops at both ends', () => {
    expect(stepOption(0, 'ArrowDown', 8)).toBe(1);
    expect(stepOption(7, 'ArrowDown', 8)).toBe(7);
    expect(stepOption(3, 'ArrowUp', 8)).toBe(2);
    expect(stepOption(0, 'ArrowUp', 8)).toBe(0);
  });

  it('stays on the first option when there are no results', () => {
    expect(stepOption(0, 'ArrowDown', 0)).toBe(0);
    expect(stepOption(0, 'ArrowUp', 0)).toBe(0);
  });
});

describe('revealOption', () => {
  /** jsdom has no layout: 8 options of 50px, a 4px padding, 200px visible. */
  function list(): HTMLUListElement {
    const ul = document.createElement('ul');
    ul.style.paddingTop = '4px';
    Object.defineProperty(ul, 'clientHeight', { value: 200 });
    Object.defineProperty(ul, 'scrollTop', { value: 0, writable: true });
    for (let index = 0; index < 8; index += 1) {
      const li = document.createElement('li');
      Object.defineProperty(li, 'offsetTop', { value: 4 + index * 50 });
      Object.defineProperty(li, 'offsetHeight', { value: 50 });
      ul.append(li);
    }
    return ul;
  }

  it('scrolls down just enough to show an option below the visible part', () => {
    const ul = list();
    revealOption(ul, 4); // 204–254, plus the bottom padding
    expect(ul.scrollTop).toBe(58);
  });

  it('scrolls up to an option above the visible part', () => {
    const ul = list();
    ul.scrollTop = 300;
    revealOption(ul, 2); // starts at 104
    expect(ul.scrollTop).toBe(100);
    revealOption(ul, 0);
    expect(ul.scrollTop).toBe(0);
  });

  it('leaves the list alone when the option is already visible', () => {
    const ul = list();
    ul.scrollTop = 40;
    revealOption(ul, 2);
    expect(ul.scrollTop).toBe(40);
  });

  it('does nothing without a list or an option', () => {
    expect(() => revealOption(null, 0)).not.toThrow();
    const ul = list();
    revealOption(ul, 20);
    expect(ul.scrollTop).toBe(0);
  });
});
