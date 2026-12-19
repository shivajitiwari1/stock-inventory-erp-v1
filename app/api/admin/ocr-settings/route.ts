// Superseded by the authenticated platform workspace. Never delegate to a tenant.
function retired(){return Response.json({error:'Retired route'},{status:404})}
export const GET=retired
export const POST=retired
