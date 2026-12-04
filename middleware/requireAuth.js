const { userCount, findUserById } = require('../utils/auth');

/**
 * Gates every route behind a login, except the login/setup pages themselves and the
 * public (token-based, not session-based) vendor consent pages.
 * - No users exist yet at all -> send to /setup (first-run admin creation).
 * - Users exist but this request has no session -> send to /login.
 * - Otherwise attach the current user to res.locals and continue.
 */
function requireAuth(req, res, next) {
  const publicPaths = [/^\/login(\/|$)/, /^\/setup(\/|$)/, /^\/consent\//, /^\/public\//];
  if (publicPaths.some((re) => re.test(req.path))) return next();

  if (userCount() === 0) {
    return res.redirect('/setup');
  }

  if (!req.session || !req.session.userId) {
    return res.redirect('/login?next=' + encodeURIComponent(req.originalUrl));
  }

  const user = findUserById(req.session.userId);
  if (!user) {
    req.session.destroy(() => {});
    return res.redirect('/login');
  }

  res.locals.currentUser = user;
  next();
}

module.exports = requireAuth;
