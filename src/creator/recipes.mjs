// The furnish recipes (furnish/1; in soulsimulation/soulsimulation, packages/world-compiler/recipes/furnish, which the kit
// carries under their first folder's name), by style: imported one by one so
// the served client carries them (`served/build.mjs` follows relative imports).
import apartmentBlock from '../../kit/share/tools/god-skill/recipes/furnish/apartment-block.json' with { type: 'json' };
import bank from '../../kit/share/tools/god-skill/recipes/furnish/bank.json' with { type: 'json' };
import bar from '../../kit/share/tools/god-skill/recipes/furnish/bar.json' with { type: 'json' };
import barn from '../../kit/share/tools/god-skill/recipes/furnish/barn.json' with { type: 'json' };
import cabin from '../../kit/share/tools/god-skill/recipes/furnish/cabin.json' with { type: 'json' };
import cafe from '../../kit/share/tools/god-skill/recipes/furnish/cafe.json' with { type: 'json' };
import chapel from '../../kit/share/tools/god-skill/recipes/furnish/chapel.json' with { type: 'json' };
import church from '../../kit/share/tools/god-skill/recipes/furnish/church.json' with { type: 'json' };
import cornerShop from '../../kit/share/tools/god-skill/recipes/furnish/corner-shop.json' with { type: 'json' };
import cottage from '../../kit/share/tools/god-skill/recipes/furnish/cottage.json' with { type: 'json' };
import courtyardEntry from '../../kit/share/tools/god-skill/recipes/furnish/courtyard-entry.json' with { type: 'json' };
import dormitory from '../../kit/share/tools/god-skill/recipes/furnish/dormitory.json' with { type: 'json' };
import fireStation from '../../kit/share/tools/god-skill/recipes/furnish/fire-station.json' with { type: 'json' };
import garage from '../../kit/share/tools/god-skill/recipes/furnish/garage.json' with { type: 'json' };
import greenhouse from '../../kit/share/tools/god-skill/recipes/furnish/greenhouse.json' with { type: 'json' };
import hall from '../../kit/share/tools/god-skill/recipes/furnish/hall.json' with { type: 'json' };
import hospital from '../../kit/share/tools/god-skill/recipes/furnish/hospital.json' with { type: 'json' };
import hotel from '../../kit/share/tools/god-skill/recipes/furnish/hotel.json' with { type: 'json' };
import house from '../../kit/share/tools/god-skill/recipes/furnish/house.json' with { type: 'json' };
import library from '../../kit/share/tools/god-skill/recipes/furnish/library.json' with { type: 'json' };
import mall from '../../kit/share/tools/god-skill/recipes/furnish/mall.json' with { type: 'json' };
import mansion from '../../kit/share/tools/god-skill/recipes/furnish/mansion.json' with { type: 'json' };
import mobileHome from '../../kit/share/tools/god-skill/recipes/furnish/mobile-home.json' with { type: 'json' };
import museum from '../../kit/share/tools/god-skill/recipes/furnish/museum.json' with { type: 'json' };
import officeBlock from '../../kit/share/tools/god-skill/recipes/furnish/office-block.json' with { type: 'json' };
import pavilion from '../../kit/share/tools/god-skill/recipes/furnish/pavilion.json' with { type: 'json' };
import petrolStation from '../../kit/share/tools/god-skill/recipes/furnish/petrol-station.json' with { type: 'json' };
import policeStation from '../../kit/share/tools/god-skill/recipes/furnish/police-station.json' with { type: 'json' };
import prison from '../../kit/share/tools/god-skill/recipes/furnish/prison.json' with { type: 'json' };
import restaurant from '../../kit/share/tools/god-skill/recipes/furnish/restaurant.json' with { type: 'json' };
import school from '../../kit/share/tools/god-skill/recipes/furnish/school.json' with { type: 'json' };
import shed from '../../kit/share/tools/god-skill/recipes/furnish/shed.json' with { type: 'json' };
import shop from '../../kit/share/tools/god-skill/recipes/furnish/shop.json' with { type: 'json' };
import supermarket from '../../kit/share/tools/god-skill/recipes/furnish/supermarket.json' with { type: 'json' };
import theatre from '../../kit/share/tools/god-skill/recipes/furnish/theatre.json' with { type: 'json' };
import tower from '../../kit/share/tools/god-skill/recipes/furnish/tower.json' with { type: 'json' };
import townHall from '../../kit/share/tools/god-skill/recipes/furnish/town-hall.json' with { type: 'json' };
import townhouse from '../../kit/share/tools/god-skill/recipes/furnish/townhouse.json' with { type: 'json' };
import townhouseRow from '../../kit/share/tools/god-skill/recipes/furnish/townhouse-row.json' with { type: 'json' };

/** The recipes by style. */
export const RECIPES = {
  'apartment-block': apartmentBlock,
  'bank': bank,
  'bar': bar,
  'barn': barn,
  'cabin': cabin,
  'cafe': cafe,
  'chapel': chapel,
  'church': church,
  'corner-shop': cornerShop,
  'cottage': cottage,
  'courtyard-entry': courtyardEntry,
  'dormitory': dormitory,
  'fire-station': fireStation,
  'garage': garage,
  'greenhouse': greenhouse,
  'hall': hall,
  'hospital': hospital,
  'hotel': hotel,
  'house': house,
  'library': library,
  'lighthouse': tower, // round, with a winding stair: a hall, a room on each floor and the lantern
  'mall': mall,
  'mansion': mansion,
  'mobile-home': mobileHome,
  'museum': museum,
  'office-block': officeBlock,
  'pavilion': pavilion,
  'petrol-station': petrolStation,
  'police-station': policeStation,
  'prison': prison,
  'restaurant': restaurant,
  'school': school,
  'shed': shed,
  'shop': shop,
  'supermarket': supermarket,
  'theatre': theatre,
  'tower': tower,
  'town-hall': townHall,
  'townhouse': townhouse,
  'townhouse-row': townhouseRow,
};
