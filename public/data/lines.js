// London Monorail line data.
//
// SURVEY STATUS: provisional. Station positions below are approximate and the
// route is drawn station to station. They will be replaced with surveyed
// OpenStreetMap positions, a street-following route and building heights.
// Anything marked survey: false is shown on the site as a draft.

window.LM = {
  survey: false,
  lines: [
    {
      id: 'l1',
      name: 'The 1863 Line',
      short: 'Line 1',
      color: '#c8102e',
      blurb: 'Above the route of the world\'s first underground railway, the Metropolitan, which opened between Paddington and Farringdon on 10 January 1863 and later reached Liverpool Street. The beam follows the old New Road, today\'s Marylebone Road and Euston Road, which the Met was built underneath.',
      // Stations in order, west to east. ll = [lat, lng], provisional until surveyed.
      stations: [
        { id: 'pad', name: 'Paddington', ll: [51.5154, -0.1755], note: 'Brunel\'s Great Western terminus. The Met\'s first western end was here.' },
        { id: 'edg', name: 'Edgware Road', ll: [51.5199, -0.1679], note: 'Where Marylebone Road begins.' },
        { id: 'bak', name: 'Baker Street', ll: [51.5226, -0.1571], note: 'One of the original 1863 stations.' },
        { id: 'gps', name: 'Great Portland Street', ll: [51.5238, -0.1439], note: 'On the Marylebone Road, by Regent\'s Park.' },
        { id: 'eus', name: 'Euston Square', ll: [51.5258, -0.1359], note: 'For Euston and University College.' },
        { id: 'kxs', name: 'King\'s Cross St Pancras', ll: [51.5308, -0.1238], note: 'Two great termini side by side.' },
        { id: 'far', name: 'Farringdon', ll: [51.5203, -0.1053], note: 'The Met\'s original eastern terminus in 1863.' },
        { id: 'bar', name: 'Barbican', ll: [51.5204, -0.0979], note: 'By the Barbican Centre.' },
        { id: 'moo', name: 'Moorgate', ll: [51.5186, -0.0886], note: 'Into the City of London.' },
        { id: 'liv', name: 'Liverpool Street', ll: [51.5178, -0.0823], note: 'End of the line, for now.' },
      ],
      // Street-following route. Empty until surveyed: the map draws station to station meanwhile.
      route: [],
    },
  ],
  // Building outlines with heights along each line, filled in by the survey.
  buildings: null,
};
