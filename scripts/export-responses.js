// Run on the host that owns the data. Output contains private contact details.
import {DatabaseSync} from 'node:sqlite';
import {join} from 'node:path';
const db=new DatabaseSync(join(process.env.DATA_DIR || 'data','planner.sqlite'),{readOnly:true});
const rows=db.prepare('SELECT body FROM responses').all().map(row=>JSON.parse(row.body));
console.log(JSON.stringify(rows,null,2));db.close();
