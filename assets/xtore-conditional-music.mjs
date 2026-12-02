export const XTORE_VIRTUAL_SCREEN = 'xtore-virtual-zapatillas';

// Carlos's local music choices, not an update to the public segmentation matrix.
// IDs verified in the public Pixeria index; URLs/types must still resolve there.
export const XTORE_MUSIC_ASSETS=Object.freeze({
  person:'1786533143983-n2y09e', // Berlin — Take My Breath Away (Top Gun).
  car:'1786532932584-a1412h', // Huey Lewis & The News — The Power Of Love.
  motorcycle:'1786532932584-a1412h',
  bicycle:'1789214248874-j6qqjo', // Pixeria #998 — Azul y Negro: Me estoy volviendo loco.
});
// The car and motorcycle clip opens with 1.08 s of black in both Stock encodes.
const START_FRACTION_BY_KIND=Object.freeze({car:0.004,motorcycle:0.004,bicycle:0.5});

export function xtoreMusicRules(screen){
  if(screen!==XTORE_VIRTUAL_SCREEN)return null;
  return {
    target:XTORE_VIRTUAL_SCREEN,source:'xtore-local-music',
    rules:Object.entries(XTORE_MUSIC_ASSETS).map(([kind,id])=>({
      id:`xtore-music-${kind}`,kind,enabled:true,minCount:1,
      gender:'any',age:'any',slot:'any',category:'any',tag:'',medio:'any',
      assets:[id],musicOnly:true,conds:[],join:'and',
      ...(START_FRACTION_BY_KIND[kind]?{startFraction:START_FRACTION_BY_KIND[kind]}:{}),
    })),
    default:{category:'any',tag:'',medio:'any'},
  };
}
