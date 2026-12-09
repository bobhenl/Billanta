import { market as ch } from './ch';
import type { CompetitorMarket, MarketBrand } from './types';

/**
 * Liechtenstein reuses the Swiss comparison. Liechtenstein firms use the
 * Swiss franc and the Swiss QR-bill, and none of the three vendors has a
 * separate Liechtenstein page or price list, so the Swiss list prices are
 * the ones a Liechtenstein customer sees. What does not carry over is VAT:
 * Liechtenstein files with its own Steuerverwaltung, not the Swiss ESTV, so
 * the VAT row and bexio's ESTV reason are left out. None of the vendors'
 * pages confirms service in Liechtenstein in so many words (see the note).
 */
const withoutEstv = (brand: MarketBrand): MarketBrand =>
  brand.key === 'bexio'
    ? {
        ...brand,
        page: {
          ...brand.page,
          suitsThem: brand.page.suitsThem.map((text, i) =>
            i === 0
              ? {
                  en: 'You want bookkeeping in the same app as your invoices. Billanta has none.',
                  cs: 'Chcete účetnictví ve stejné aplikaci jako faktury. Billanta ho nemá.',
                  sk: 'Chcete účtovníctvo v tej istej aplikácii ako faktúry. Billanta ho nemá.',
                  local: 'Sie wollen die Buchhaltung in derselben App wie Ihre Rechnungen. Billanta hat keine.'
                }
              : text
          )
        }
      }
    : brand;

export const market: CompetitorMarket = {
  ...ch,
  country: 'LI',
  brands: ch.brands.map(withoutEstv),
  rows: ch.rows.filter((row) => row.key !== 'vat'),
  notes: [
    ...(ch.notes ?? []),
    {
      en: 'Swiss list prices: the vendors have no separate Liechtenstein price list, and their pages do not say outright that they serve Liechtenstein firms.',
      cs: 'Švýcarské ceníkové ceny: dodavatelé nemají zvláštní ceník pro Lichtenštejnsko a jejich stránky výslovně neuvádějí, že obsluhují lichtenštejnské firmy.',
      sk: 'Švajčiarske cenníkové ceny: dodávatelia nemajú osobitný cenník pre Lichtenštajnsko a ich stránky výslovne neuvádzajú, že obsluhujú lichtenštajnské firmy.',
      local: 'Schweizer Listenpreise: Die Anbieter haben keine eigene Preisliste für Liechtenstein, und ihre Seiten sagen nicht ausdrücklich, dass sie Liechtensteiner Firmen bedienen.'
    }
  ]
};
