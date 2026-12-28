// soulsimulation/soulsimulation#11620: houses with rooms inside their storeys, for the tests that build them and walk through them.
/** Twelve houses as people ask for them. */
export const HOUSES = {
  family: { size: [10, 8], storeys: [['kitchen', 'hall', 'bedroom', 'bedroom'], ['studio', 'bath']] },
  flat: { size: [9, 7], storeys: [['living room', 'kitchen', 'bedroom', 'bathroom']] },
  two: { size: [6, 5], storeys: [['kitchen', 'bedroom']] },
  town: { size: [7, 10], storeys: [['hall', 'living room', 'kitchen'], ['landing', 'bedroom', 'bedroom', 'bath'], ['studio', 'store']] },
  corner: { polygon: [[-6, 6], [6, 6], [6, -1], [0, -1], [0, -7], [-6, -7]], storeys: [['hall', 'kitchen', 'living room', 'bath'], ['landing', 'bedroom', 'bedroom', 'bath']] },
  attic: { size: [8, 8], storeys: [['hall', 'kitchen', 'living room'], 'attic'] },
  cafe: { size: [12, 8], storeys: [['cafe', 'kitchen', 'store', 'toilet']], doors: [{ wide: 1.4 }, { side: 'back' }] },
  school: { size: [16, 10], storeys: [['hall', 'classroom', 'classroom', 'classroom', 'office', 'toilet']], roof: 'flat' },
  inn: { size: [14, 10], storeys: [['lobby', 'dining room', 'kitchen', 'office'], ['corridor', 'guest room', 'guest room', 'guest room', 'guest room', 'bath']] },
  clinic: { size: [11, 9], storeys: [{ rooms: ['entrance', 'waiting room', 'exam room', 'exam room', 'bath'], high: 3.4 }], roof: 'flat' },
  artist: { size: [7, 7], storeys: [['studio', 'kitchen'], ['bedroom', 'bath']] },
  villa: { size: [13, 9], storeys: [['hall', 'living room', 'dining room', 'kitchen', 'bath'], ['hall', 'bedroom', 'bedroom', 'bedroom', 'bath', 'library']] },
};
