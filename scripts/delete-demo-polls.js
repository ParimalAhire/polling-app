// Deletes ONLY the three demo polls (and the votes stored inside them). Accounts are not touched.
const d = db.getSiblingDB('pollsdb');
const r = d.polls.deleteMany({ question: { $in: [
  'Which database should our startup use?',
  'Best day for the team demo?',
  'Should we use Docker Compose for staging?'
] } });
print('deleted polls: ' + r.deletedCount);
print('polls left: ' + d.polls.countDocuments({}) + '   accounts left: ' + d.users.countDocuments({}));
