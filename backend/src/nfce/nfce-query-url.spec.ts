import { nfceQueryLink } from './nfce-query-url.js';

const KEY = '35261011222333000181650010000012341123456780';

describe('nfceQueryLink', () => {
  it('link da consulta, com a barra codificada para o celular não cortar o link', () => {
    expect(nfceQueryLink(KEY)).toBe(
      `https://www.nfce.fazenda.sp.gov.br/NFCeConsultaPublica/Paginas/ConsultaQRCode.aspx?p=${KEY}%7C3%7C1`,
    );
  });
});
