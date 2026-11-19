// Every source the app cites. Claims point here by id; the spec panel shows the title and links out.

export type Grade = 'official' | 'analyst' | 'approx';

export interface Source {
  id: string;
  title: string;
  publisher: string;
  url: string;
  /** Default grade of a claim taken from this source. */
  grade: Grade;
  note?: string;
}

export const SOURCES: Source[] = [
  {
    id: 'lm-fastfacts',
    title: 'F-35 Fast Facts, January 2021',
    publisher: 'Lockheed Martin',
    url: 'https://www.f35.com/content/dam/lockheed-martin/aero/f35/documents/F-35%20Fast%20Facts%20-%20January%202021.pdf',
    grade: 'official',
  },
  {
    id: 'lm-bcard',
    title: 'F-35B product card',
    publisher: 'Lockheed Martin',
    url: 'https://www.f35.com/content/dam/lockheed-martin/aero/f35/documents/FG19-00608_002%20Product%20Card%20F-35B%20media.pdf',
    grade: 'official',
  },
  {
    id: 'codeone',
    title: 'X to F: F-35 Lightning II and its X-35 predecessors',
    publisher: 'Code One (Lockheed Martin), May 2008',
    url: 'https://www.codeonemagazine.com/f35_article.html?item_id=28',
    grade: 'official',
    note: 'Written in 2008, when early production jets were being built. Later changes are not covered.',
  },
  {
    id: 'rr-lift',
    title: 'Rolls-Royce LiftSystem',
    publisher: 'Rolls-Royce',
    url: 'https://www.rolls-royce.com/products-and-services/defence/aerospace/combat-jets/rolls-royce-liftsystem.aspx',
    grade: 'official',
  },
  {
    id: 'jpo-dsi',
    title: 'Diverterless supersonic inlet',
    publisher: 'F-35 Joint Program Office',
    url: 'https://www.jsf.mil/diverterless_inlet',
    grade: 'official',
  },
  {
    id: 'raf',
    title: 'About the F-35B Lightning',
    publisher: 'Royal Air Force',
    url: 'https://www.raf.mod.uk/aircraft/lightning/',
    grade: 'official',
  },
  {
    id: 'apa-2002',
    title: 'Lockheed-Martin F-35 Joint Strike Fighter analysis',
    publisher: 'Air Power Australia (C. Kopp), 2002',
    url: 'https://www.ausairpower.net/jsf-analysis-2002.html',
    grade: 'analyst',
  },
  {
    id: 'aft-f135',
    title: 'F-35 Pratt & Whitney engine analysis',
    publisher: 'Airforce Technology',
    url: 'https://www.airforce-technology.com/features/featurelockheed-martin-f35-pratt-whitney-engine-analysis/',
    grade: 'analyst',
  },
  {
    id: 'wiki-f135',
    title: 'Pratt & Whitney F135',
    publisher: 'Wikipedia (secondary, cites P&W and Jane’s)',
    url: 'https://en.wikipedia.org/wiki/Pratt_%26_Whitney_F135',
    grade: 'analyst',
    note: 'An encyclopedia summary. Used only where no primary figure is public, and marked as such.',
  },
  {
    id: 'ingenia',
    title: 'A flexible jet fighter',
    publisher: 'Ingenia (Royal Academy of Engineering), 2004',
    url: 'https://ingenia.org.uk/articles/a-flexible-jet-fighter/',
    grade: 'analyst',
  },
  {
    id: 'cw-skin',
    title: 'Skinning the F-35 fighter',
    publisher: 'CompositesWorld',
    url: 'https://www.compositesworld.com/articles/skinning-the-f-35-fighter',
    grade: 'analyst',
  },
  {
    id: 'scalemates-36170',
    title: 'Camouflage Grey FS 36170 (F-16, F-35)',
    publisher: 'Scalemates paint reference',
    url: 'https://www.scalemates.com/colors/color.php?id=12675',
    grade: 'approx',
    note: 'Scale modellers’ consensus, not a Lockheed specification.',
  },
  {
    id: 'finescale-italeri',
    title: 'Workbench review: Italeri 1/72 F-35C',
    publisher: 'FineScale Modeler, 2024',
    url: 'https://finescale.com/product-info/kit-reviews/2024/11/workbench-review-italeri-172-scale-f-35c-lightning-ii-plastic-model-kit',
    grade: 'approx',
  },
  {
    id: 'mb-us16e',
    title: 'US16E ejection seat',
    publisher: 'Martin-Baker',
    url: 'https://martin-baker.com/ejection-seats/us16e/',
    grade: 'official',
  },
  {
    id: 'mb-us16e-sheet',
    title: 'US16E data sheet',
    publisher: 'Martin-Baker, 2023',
    url: 'https://martin-baker.com/wp-content/uploads/2023/11/MB-US16E-Seat-Data-Sheet-2023-QR.pdf',
    grade: 'official',
  },
  {
    id: 'ma-pcd',
    title: 'F-35 fighter jet will use cockpit display from L-3 Communications',
    publisher: 'Military & Aerospace Electronics',
    url: 'https://www.militaryaerospace.com/power/article/16712789/f-35-fighter-jet-will-use-cockpit-display-from-l-3-communications',
    grade: 'analyst',
  },
  {
    id: 'fg-pcd',
    title: 'Elbit, Harris to replace panoramic display in F-35',
    publisher: 'FlightGlobal, 2017',
    url: 'https://www.flightglobal.com/news/articles/elbit-harris-to-replace-panoramic-display-in-f-35-c-438871',
    grade: 'analyst',
  },
  {
    id: 'collins-hmds',
    title: 'F-35 Gen III Helmet Mounted Display System',
    publisher: 'Collins Aerospace',
    url: 'https://rtx.com/collinsaerospace/what-we-do/industries/military-and-defense/displays-and-controls/airborne/helmet-mounted-displays/f-35-gen-iii-helmet-mounted-display-system',
    grade: 'official',
  },
  {
    id: 'bae-inceptors',
    title: 'Active inceptor systems',
    publisher: 'BAE Systems',
    url: 'https://www.baesystems.com/en/product/active-inceptors',
    grade: 'official',
  },
  {
    id: 'gkn-canopy',
    title: 'GKN Aerospace to double F-35 canopy production capacity',
    publisher: 'GKN Aerospace, via Aviation Pros',
    url: 'https://www.aviationpros.com/engines-components/press-release/55056661/gkn-aerospace-gkn-aerospace-to-double-f-35-canopy-production-capacity-as-demand-ramps-up',
    grade: 'official',
  },
  {
    id: 'aerospaceweb-bays',
    title: 'F-35 JSF weapon carriage capacity',
    publisher: 'Aerospaceweb.org',
    url: 'https://aerospaceweb.org/question/planes/q0163.shtml',
    grade: 'analyst',
  },
  {
    id: 'milcom-f35b',
    title: 'F-35B Lightning II',
    publisher: 'Military.com',
    url: 'https://www.military.com/equipment/f-35b-lightning-ii',
    grade: 'analyst',
  },
  {
    id: 'twz-sidekick',
    title: 'F-35 closer to carrying six AIM-120 missiles internally',
    publisher: 'The War Zone, quoting a Lockheed Martin statement',
    url: 'https://www.twz.com/adapter-for-f-35-internal-carriage-of-six-aim-120-missiles-is-progressing',
    grade: 'analyst',
  },
  {
    id: 'navair-amraam',
    title: 'AIM-120 AMRAAM',
    publisher: 'Naval Air Systems Command',
    url: 'https://www.navair.navy.mil/product/AMRAAM',
    grade: 'official',
  },
  {
    id: 'af-jdam',
    title: 'Joint Direct Attack Munition GBU-31/32/38',
    publisher: 'U.S. Air Force fact sheet',
    url: 'https://www.af.mil/About-Us/Fact-Sheets/Display/Article/104572/joint-direct-attack-munition-gbu-313238/',
    grade: 'official',
  },
  {
    id: 'valka-gbu32',
    title: 'GBU-32 JDAM',
    publisher: 'Valka.cz',
    url: 'https://en.valka.cz/topic/view/20506',
    grade: 'analyst',
  },
  {
    id: 'jpo-aesa',
    title: 'AN/APG-81 AESA',
    publisher: 'F-35 Lightning II Joint Program Office',
    url: 'https://www.jsf.mil/aesa',
    grade: 'official',
  },
  {
    id: 'ng-apg81',
    title: 'AN/APG-81 Active Electronically Scanned Array (AESA) Fire Control Radar',
    publisher: 'Northrop Grumman',
    url: 'https://www.northropgrumman.com/what-we-do/air/an-apg-81-active-electronically-scanned-array-aesa-fire-control-radar',
    grade: 'official',
  },
  {
    id: 'wiki-das',
    title: 'AN/AAQ-37 Distributed Aperture System',
    publisher: 'Wikipedia',
    url: 'https://en.wikipedia.org/wiki/AN/AAQ-37_Distributed_Aperture_System',
    grade: 'analyst',
    note: 'Cites Northrop Grumman and Defense News for the maker and the 2018 switch to Raytheon.',
  },
  {
    id: 'navair-f35',
    title: 'F-35 Lightning II',
    publisher: 'Naval Air Systems Command',
    url: 'https://www.navair.navy.mil/product/F-35-Lightning-II',
    grade: 'official',
  },
  {
    id: 'lm-2005-assembly',
    title: 'Lockheed Martin F-35 team on track for final-assembly start in late spring',
    publisher: 'Lockheed Martin press release (2005), via GlobalSecurity',
    url: 'https://www.globalsecurity.org/military/library/news/2005/02/mil-050216-lockheed-martin02.htm',
    grade: 'official',
    note: 'Names the build split: forward fuselage and wings in Fort Worth, centre fuselage in Palmdale, aft fuselage and tails in Samlesbury.',
  },
  {
    id: 'upi-ng-center',
    title: 'Northrop Grumman produces center fuselage for Japanese F-35',
    publisher: 'UPI (2015)',
    url: 'https://www.upi.com/Business_News/Security-Industry/2015/10/05/Northrop-Grumman-produces-center-fuselage-for-Japanese-F-35/9261444065158/',
    grade: 'analyst',
  },
  {
    id: 'asd-alcoa',
    title: 'Alcoa wins titanium contract with Lockheed Martin for F-35',
    publisher: 'ASDNews (2015)',
    url: 'https://www.asdnews.com/news/contracts/2015/10/07/alcoa-wins-titanium-contract-with-lockheed-martin-f35-joint-strike-fighter',
    grade: 'analyst',
  },
  {
    id: 'howmet-f35',
    title: 'Engineering speed, stealth and agility',
    publisher: 'Howmet Aerospace (formerly Arconic and Alcoa)',
    url: 'https://howmet.com/?p=2907',
    grade: 'official',
    note: 'The forging supplier’s own page on its one-piece F-35 bulkheads.',
  },
  {
    id: 'lm-f35b-card',
    title: 'F-35B: The World’s First Supersonic STOVL Aircraft (product card)',
    publisher: 'Lockheed Martin',
    url: 'https://www.lockheedmartin.com/content/dam/lockheed-martin/aero/f35/documents/F-35B%20Product%20Card.pdf',
    grade: 'official',
  },
  {
    id: 'lm-fastfacts-2020',
    title: 'F-35 Fast Facts, August 2020',
    publisher: 'Lockheed Martin',
    url: 'https://www.lockheedmartin.com/content/dam/lockheed-martin/aero/documents/F-35/F35FastFacts8_2020.pdf',
    grade: 'official',
  },
  {
    id: 'fitted',
    title: 'Fitted to the published figures in this panel and to public photographs',
    publisher: 'This app',
    url: '',
    grade: 'approx',
  },
];

export const sourceById = (id: string): Source => {
  const s = SOURCES.find((x) => x.id === id);
  if (!s) throw new Error(`Unknown source ${id}`);
  return s;
};
