// Role gate for a route or router. Pairs with requireAuth, which has already
// put the decoded session on req.user by the time this runs.
//
// The sidebar hides links a cashier may not use, but that is cosmetic — these
// checks are what actually stop a cashier from calling a manager endpoint.

module.exports = function requireRole(...roles) {
  return function roleGate(req, res, next) {
    if (!req.user) return res.status(401).json({ error: 'Not authenticated' })
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: `This action requires ${roles.join(' or ')} access` })
    }
    next()
  }
}
