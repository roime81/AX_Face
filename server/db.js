import pg from 'pg';
const {Pool}=pg;
export function createStore(connectionString){
 if(!connectionString)throw Error('DATABASE_URL is required');
 const pool=new Pool({connectionString,max:10,connectionTimeoutMillis:5000,statement_timeout:8000,idleTimeoutMillis:30000});
 pool.on('error',()=>console.error('PostgreSQL pool connection lost'));
 return {
  async migrate(){
   const c=await pool.connect();
   try{
    await c.query('BEGIN');
    await c.query('SELECT pg_advisory_xact_lock(762318)');
    await c.query(`CREATE TABLE IF NOT EXISTS ax_face_preferences (
      actor text PRIMARY KEY, theme text NOT NULL CHECK(theme IN ('light','dark')),
      atespace text NOT NULL, updated_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS ax_face_inventory (
      atespace text PRIMARY KEY, inventory jsonb NOT NULL, observed_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS ax_face_audit (
      id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, operation_id uuid NOT NULL,
      actor text NOT NULL, atespace text NOT NULL, action text NOT NULL,
      resource text NOT NULL, outcome text NOT NULL CHECK(outcome IN ('requested','accepted','unknown','failed','saved')),
      occurred_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS ax_face_audit_space_id ON ax_face_audit(atespace,id DESC);
    CREATE TABLE IF NOT EXISTS ax_face_account (
      id integer PRIMARY KEY CHECK(id=1), actor text NOT NULL,
      username text NOT NULL, password_hash text NOT NULL, must_change boolean NOT NULL,
      credential_version integer NOT NULL DEFAULT 1, updated_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS ax_face_sessions (
      token_hash text PRIMARY KEY, actor text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL
    );
    ALTER TABLE ax_face_sessions ADD COLUMN IF NOT EXISTS credential_version integer;
    CREATE INDEX IF NOT EXISTS ax_face_sessions_expiry ON ax_face_sessions(expires_at);
    CREATE TABLE IF NOT EXISTS ax_face_drafts (
      actor text NOT NULL, atespace text NOT NULL, name text NOT NULL,
      manifest jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY(actor,atespace,name)
    );`);
    await c.query('COMMIT');
   }catch(e){await c.query('ROLLBACK').catch(()=>{});throw e}finally{c.release()}
  },
  async ready(){await pool.query('SELECT 1')},
  async account(){return (await pool.query('SELECT actor,username,password_hash,must_change,credential_version FROM ax_face_account WHERE id=1')).rows[0]||null},
  async initializeAccount(username,hash,mustChange){
   await pool.query('INSERT INTO ax_face_account(id,actor,username,password_hash,must_change) VALUES(1,$1,$1,$2,$3) ON CONFLICT(id) DO NOTHING',[username,hash,mustChange]);
   return this.account();
  },
  async rotateAccount(version,username,hash,mustChange=false){
   const c=await pool.connect();
   try{
    await c.query('BEGIN');
    const r=await c.query('UPDATE ax_face_account SET username=$2,password_hash=$3,must_change=$4,credential_version=credential_version+1,updated_at=now() WHERE id=1 AND credential_version=$1',[version,username,hash,mustChange]);
    if(r.rowCount!==1){await c.query('ROLLBACK');return false}
    await c.query('DELETE FROM ax_face_sessions');
    await c.query('COMMIT');return true;
   }catch(e){await c.query('ROLLBACK').catch(()=>{});throw e}finally{c.release()}
  },
  async createSession(hash,actor,seconds,version=null){
   await pool.query('DELETE FROM ax_face_sessions WHERE expires_at <= now()');
   await pool.query("INSERT INTO ax_face_sessions(token_hash,actor,expires_at,credential_version) VALUES($1,$2,now()+$3*interval '1 second',$4)",[hash,actor,seconds,version]);
  },
  async session(hash){return (await pool.query('SELECT actor,expires_at,credential_version FROM ax_face_sessions WHERE token_hash=$1 AND expires_at>now()',[hash])).rows[0]||null},
  async revokeSession(hash){await pool.query('DELETE FROM ax_face_sessions WHERE token_hash=$1',[hash])},
  async preference(actor){return (await pool.query('SELECT theme,atespace FROM ax_face_preferences WHERE actor=$1',[actor])).rows[0]||null},
  async savePreference(actor,theme,space){await pool.query('INSERT INTO ax_face_preferences(actor,theme,atespace) VALUES($1,$2,$3) ON CONFLICT(actor) DO UPDATE SET theme=excluded.theme,atespace=excluded.atespace,updated_at=now()',[actor,theme,space])},
  async saveInventory(space,inventory){return (await pool.query('INSERT INTO ax_face_inventory(atespace,inventory) VALUES($1,$2) ON CONFLICT(atespace) DO UPDATE SET inventory=excluded.inventory,observed_at=now() RETURNING observed_at',[space,JSON.stringify(inventory)])).rows[0].observed_at},
  async inventory(space){return (await pool.query('SELECT inventory,observed_at FROM ax_face_inventory WHERE atespace=$1',[space])).rows[0]||null},
  async audit(id,actor,space,action,resource,outcome){await pool.query('INSERT INTO ax_face_audit(operation_id,actor,atespace,action,resource,outcome) VALUES($1,$2,$3,$4,$5,$6)',[id,actor,space,action,resource,outcome])},
  async events(space){return (await pool.query('SELECT id,operation_id,actor,atespace,action,resource,outcome,occurred_at FROM ax_face_audit WHERE atespace=$1 ORDER BY id DESC LIMIT 100',[space])).rows},
  async drafts(actor,space){return (await pool.query('SELECT name,manifest,updated_at FROM ax_face_drafts WHERE actor=$1 AND atespace=$2 ORDER BY updated_at DESC LIMIT 100',[actor,space])).rows},
  async saveDraft(actor,space,name,manifest,id){
   const c=await pool.connect();
   try{await c.query('BEGIN');
    await c.query('INSERT INTO ax_face_drafts(actor,atespace,name,manifest) VALUES($1,$2,$3,$4) ON CONFLICT(actor,atespace,name) DO UPDATE SET manifest=excluded.manifest,updated_at=now()',[actor,space,name,JSON.stringify(manifest)]);
    await c.query("INSERT INTO ax_face_audit(operation_id,actor,atespace,action,resource,outcome) VALUES($1,$2,$3,'save-draft',$4,'saved')",[id,actor,space,name]);
    await c.query('COMMIT');
   }catch(e){await c.query('ROLLBACK').catch(()=>{});throw e}finally{c.release()}
  },
  close(){return pool.end()}
 };
}
