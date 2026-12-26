/** Keep DMR register visibility and import API admission aligned with the
 * platform submodule entitlement returned by /api/auth/me. */
export function isDmrExcelImportEnabled(modules: readonly string[]): boolean {
  return modules.includes('dmr') && modules.includes('dmr:/dmr/import');
}
