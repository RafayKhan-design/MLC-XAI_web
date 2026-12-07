"""
Password rules for new accounts (sign-up).

The same rules are shown live in the React sign-up form
(frontend/src/utils/passwordPolicy.js); this server-side check is the one that
actually enforces them. Existing accounts are not affected - log-in only
compares the stored hash.
"""

MIN_LENGTH = 8
# bcrypt only uses the first 72 bytes, so very long passwords give a false sense of security.
MAX_LENGTH = 64


def unmet_rules(password):
    """Return the human-readable rules the password does NOT satisfy (empty = OK)."""
    password = password or ''
    problems = []
    if len(password) < MIN_LENGTH:
        problems.append(f'at least {MIN_LENGTH} characters')
    if len(password) > MAX_LENGTH:
        problems.append(f'no more than {MAX_LENGTH} characters')
    if not any(c.isupper() for c in password):
        problems.append('an uppercase letter')
    if not any(c.islower() for c in password):
        problems.append('a lowercase letter')
    if not any(c.isdigit() for c in password):
        problems.append('a number')
    if not any((not c.isalnum()) and (not c.isspace()) for c in password):
        problems.append('a special character (e.g. ! @ # $ %)')
    if any(c.isspace() for c in password):
        problems.append('no spaces')
    return problems


def password_error(password):
    """Single flash-message string, or None when the password is acceptable."""
    problems = unmet_rules(password)
    if not problems:
        return None
    return 'Password requirements not met: ' + ', '.join(problems) + '.'
