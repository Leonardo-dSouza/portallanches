import { phoneKey } from './phone.js';

describe('phoneKey', () => {
  it('celular com e sem o nono dígito é o mesmo', () => {
    expect(phoneKey('5511980000001')).toBe(phoneKey('551180000001'));
  });

  it('um fixo não passa pelo celular parecido', () => {
    expect(phoneKey('5511930000001')).not.toBe(phoneKey('551130000001'));
  });

  it('DDD diferente é outro número', () => {
    expect(phoneKey('5511980000001')).not.toBe(phoneKey('5521980000001'));
  });

  it('ignora a formatação e não mexe em número de fora do Brasil', () => {
    expect(phoneKey('+55 (11) 98000-0001')).toBe(phoneKey('5511980000001'));
    expect(phoneKey('1555980000001')).toBe('1555980000001');
  });
});
