import type { HorseCoatId } from '../entities/horse';
import type { StableProgress } from './civilianJobs';

export function buyStableHorse(stable: StableProgress, wallet: { cash: number }, id: HorseCoatId, price: number): 'owned' | 'insufficient' | 'purchased' {
  if(stable.owned.includes(id)) return 'owned';
  if(!Number.isFinite(price) || price<0 || wallet.cash<price) return 'insufficient';
  wallet.cash-=price;
  stable.owned.push(id);
  return 'purchased';
}

export function selectStableHorse(stable: StableProgress, id: HorseCoatId): boolean {
  if(!stable.owned.includes(id)) return false;
  stable.equipped=id;
  return true;
}
