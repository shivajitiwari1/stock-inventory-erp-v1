/** Indian states and union territories with their GST state codes. Names are compared when a GSTIN is missing, so forms pick from this list. */
export const INDIAN_STATES: ReadonlyArray<readonly [code: string, name: string]> = [
  ['35', 'Andaman and Nicobar Islands'], ['37', 'Andhra Pradesh'], ['12', 'Arunachal Pradesh'], ['18', 'Assam'], ['10', 'Bihar'],
  ['04', 'Chandigarh'], ['22', 'Chhattisgarh'], ['26', 'Dadra and Nagar Haveli and Daman and Diu'], ['07', 'Delhi'], ['30', 'Goa'],
  ['24', 'Gujarat'], ['06', 'Haryana'], ['02', 'Himachal Pradesh'], ['01', 'Jammu and Kashmir'], ['20', 'Jharkhand'],
  ['29', 'Karnataka'], ['32', 'Kerala'], ['38', 'Ladakh'], ['31', 'Lakshadweep'], ['23', 'Madhya Pradesh'],
  ['27', 'Maharashtra'], ['14', 'Manipur'], ['17', 'Meghalaya'], ['15', 'Mizoram'], ['13', 'Nagaland'],
  ['21', 'Odisha'], ['34', 'Puducherry'], ['03', 'Punjab'], ['08', 'Rajasthan'], ['11', 'Sikkim'],
  ['33', 'Tamil Nadu'], ['36', 'Telangana'], ['16', 'Tripura'], ['09', 'Uttar Pradesh'], ['05', 'Uttarakhand'], ['19', 'West Bengal'],
];

const GSTIN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]$/;

/** State named by a complete GSTIN, or null while it is incomplete or unknown. */
export function stateOfGstin(gstin: unknown): string | null {
  const g = String(gstin ?? '').trim().toUpperCase();
  return GSTIN.test(g) ? INDIAN_STATES.find(([code]) => code === g.slice(0, 2))?.[1] ?? null : null;
}

/** Validates a company's GST location. State is compulsory: without it GST cannot be split. */
export function gstLocation(input: { state?: unknown; gstin?: unknown }): { state: string; gstin: string | null } | { error: string } {
  const gstin = String(input.gstin ?? '').trim().toUpperCase();
  const wanted = String(input.state ?? '').trim().toLowerCase();
  const state = INDIAN_STATES.find(([, name]) => name.toLowerCase() === wanted)?.[1];
  if (!state) return { error: 'Select the state where the company is registered' };
  if (!gstin) return { state, gstin: null };
  const registered = stateOfGstin(gstin);
  if (!registered) return { error: 'GSTIN is not valid. It has 15 characters, for example 27AAAAA0000A1Z5' };
  if (registered !== state) return { error: `This GSTIN belongs to ${registered}, not ${state}` };
  return { state, gstin };
}
