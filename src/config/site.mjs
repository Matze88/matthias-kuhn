const profiles = {
  instagram: 'https://www.instagram.com/mk_newmedia/',
  strava: 'https://www.strava.com/athletes/matthias-kuhn',
};

export const siteConfig = {
  name: 'Matthias Kuhn',
  url: 'https://matthias-kuhn.at',
  language: 'de-AT',
  locale: 'de_AT',
  defaultTitle: 'Matthias Kuhn – Touren & Geschichten aus Tirol',
  titleTemplate: '%s | Matthias Kuhn',
  description:
    'Matthias Kuhn aus Reutte. Touren und Rennen in Tirol, Reisegeschichten und ein Rechner für deine eigene Strecke.',
  themeColor: '#1e6f98',
  images: { defaultOg: '/design/lake.jpeg' },
  profiles,
  entity: {
    type: 'Person',
    name: 'Matthias Kuhn',
    email: 'mk@matthias-kuhn.at',
    sameAs: Object.values(profiles),
  },
  navigation: [
    { href: '/#start', label: 'Entdecken' },
    { href: '/#touren', label: 'Touren' },
    { href: '/tourenrechner/', label: 'Tourenrechner' },
    { href: '/journal/', label: 'Journal' },
    { href: '/#ueber-mich', label: 'Über mich' },
  ],
  indexing: { excludeFromSitemap: ['/404.html', '/impressum/', '/datenschutzerklaerung/'] },
  security: { externalResourceOrigins: [] },
};
