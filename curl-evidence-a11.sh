#!/usr/bin/env bash
# Assignment 11 curl evidence.
# Usage (from the repository root, with MongoDB and the server running):
#   bash curl-evidence-a11.sh > curl-evidence-a11.txt
# Passwords are read from server/.env, never written in this file.

API=http://localhost:3000
eval "$(grep -E '^(SEED_PASSWORD|ADMIN_EMAIL|ADMIN_PASSWORD)=' server/.env)"

json() { node -pe "const d = JSON.parse(require('fs').readFileSync(0)); $1"; }
title() { echo; echo "=================================================================="; echo "### $1"; echo "=================================================================="; }

# Fresh data every run
(cd server && npm run seed --silent && npm run seed-admin --silent) > /dev/null

# Tokens and ids used below (not part of the evidence)
ALICE_LOGIN=$(curl -s -X POST $API/api/auth/login -H "Content-Type: application/json" -d "{\"email\":\"alice@example.com\",\"password\":\"$SEED_PASSWORD\"}")
ALICE=$(echo "$ALICE_LOGIN" | json "d.token")
ALICE_ID=$(echo "$ALICE_LOGIN" | json "d.user.id")
BOB_LOGIN=$(curl -s -X POST $API/api/auth/login -H "Content-Type: application/json" -d "{\"email\":\"bob@example.com\",\"password\":\"$SEED_PASSWORD\"}")
BOB=$(echo "$BOB_LOGIN" | json "d.token")
BOB_ID=$(echo "$BOB_LOGIN" | json "d.user.id")
ADMIN=$(curl -s -X POST $API/api/auth/login -H "Content-Type: application/json" -d "{\"email\":\"$ADMIN_EMAIL\",\"password\":\"$ADMIN_PASSWORD\"}" | json "d.token")
ALICE_BOOK=$(curl -s $API/api/books -H "Authorization: Bearer $ALICE" | json "d[0].id")
HERBERT=$(curl -s $API/api/authors -H "Authorization: Bearer $ALICE" | json "d.find((a) => a.name === 'Frank Herbert').id")

title "1. 201 Register (the response contains no passwordHash)"
curl -s --include -X POST $API/api/auth/register -H "Content-Type: application/json" -d '{"email":"Carol@Example.com","password":"carolpass123"}'

title "2. 201 Register with \"role\":\"admin\" in the body -> still a normal user"
curl -s --include -X POST $API/api/auth/register -H "Content-Type: application/json" -d '{"email":"dave@example.com","password":"davepass123","role":"admin"}'

title "3. 409 Duplicate email (from the unique index)"
curl -s --include -X POST $API/api/auth/register -H "Content-Type: application/json" -d '{"email":"carol@example.com","password":"carolpass123"}'

title "4. 400 Invalid email"
curl -s --include -X POST $API/api/auth/register -H "Content-Type: application/json" -d '{"email":"not-an-email","password":"longenough1"}'

title "5. 400 Password too short"
curl -s --include -X POST $API/api/auth/register -H "Content-Type: application/json" -d '{"email":"erin@example.com","password":"short"}'

title "6. 200 Login (email in upper case: compared case-insensitively)"
curl -s --include -X POST $API/api/auth/login -H "Content-Type: application/json" -d '{"email":"CAROL@example.com","password":"carolpass123"}'

title "7. 401 Login with a wrong password"
curl -s --include -X POST $API/api/auth/login -H "Content-Type: application/json" -d '{"email":"carol@example.com","password":"wrongpass123"}'

title "8. 401 Login with an unknown email (identical to 7)"
curl -s --include -X POST $API/api/auth/login -H "Content-Type: application/json" -d '{"email":"nobody@example.com","password":"wrongpass123"}'

title "9. 200 GET /api/me with a token"
curl -s --include $API/api/me -H "Authorization: Bearer $ALICE"

title "10. 401 GET /api/me without a token"
curl -s --include $API/api/me

# Tampered: Alice's real token with "role" changed to "admin" in the payload, signature unchanged
TAMPERED=$(node -e "
const [header, payload, signature] = process.argv[1].split('.');
const data = JSON.parse(Buffer.from(payload, 'base64url'));
data.role = 'admin';
console.log([header, Buffer.from(JSON.stringify(data)).toString('base64url'), signature].join('.'));
" "$ALICE")
title "11. 401 Tampered token (payload role changed to admin, old signature) used to delete an author"
echo "Tampered payload: $(echo "$TAMPERED" | cut -d. -f2 | node -pe "Buffer.from(require('fs').readFileSync(0, 'utf8').trim(), 'base64url').toString()")"
curl -s --include -X DELETE $API/api/authors/$HERBERT -H "Authorization: Bearer $TAMPERED"

# Expired: a correctly signed token for Alice with expiresIn '1s', used after 2 seconds
EXPIRED=$(cd server && node --env-file=.env -e "
import('jsonwebtoken').then(({ default: jwt }) => {
  console.log(jwt.sign({ sub: process.argv[1], role: 'user' }, process.env.JWT_SECRET, { algorithm: 'HS256', expiresIn: '1s' }));
});" "$ALICE_ID")
sleep 2
title "12. 401 Expired token (signed with expiresIn '1s', sent 2 seconds later)"
curl -s --include $API/api/me -H "Authorization: Bearer $EXPIRED"

title "13. 404 Bob asks for one of Alice's books"
curl -s --include $API/api/books/$ALICE_BOOK -H "Authorization: Bearer $BOB"

title "14. 201 Alice creates a book with Bob's id as \"owner\" -> owner is Alice ($ALICE_ID)"
curl -s --include -X POST $API/api/books -H "Authorization: Bearer $ALICE" -H "Content-Type: application/json" -d "{\"title\":\"Dune Messiah\",\"author\":\"$HERBERT\",\"year\":1969,\"owner\":\"$BOB_ID\"}"

title "15. 403 Normal user (Alice) deletes an author"
curl -s --include -X DELETE $API/api/authors/$HERBERT -H "Authorization: Bearer $ALICE"

title "16. 409 Administrator deletes an author who still has books (of any user)"
curl -s --include -X DELETE $API/api/authors/$HERBERT -H "Authorization: Bearer $ADMIN"

NEW_AUTHOR=$(curl -s -X POST $API/api/authors -H "Authorization: Bearer $ALICE" -H "Content-Type: application/json" -d '{"name":"Temporary Author"}' | json "d.id")
title "17. 204 Administrator deletes an author without books"
curl -s --include -X DELETE $API/api/authors/$NEW_AUTHOR -H "Authorization: Bearer $ADMIN"

title "18. 200 GET /api/stats for Alice"
curl -s --include $API/api/stats -H "Authorization: Bearer $ALICE"

title "19. 200 GET /api/stats for Bob (different result)"
curl -s --include $API/api/stats -H "Authorization: Bearer $BOB"

echo