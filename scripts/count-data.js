const d = db.getSiblingDB('pollsdb');
let votes = 0;
d.polls.find().forEach(p => p.options.forEach(o => { votes += o.votes; }));
print('polls=' + d.polls.countDocuments({}) + ' votes=' + votes + ' users=' + d.users.countDocuments({}));
