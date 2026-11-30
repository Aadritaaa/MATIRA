/**
 * Create a MATIRA administrator account (Step 5 — admin panel)
 *
 * Admins cannot sign up through the public register page, so use:
 *
 *   npm run create-admin -- --phone 01700000000 --password "YourStrongPass" --name "MATIRA Admin"
 *
 * Optional: --district Dhaka   --email admin@example.com
 */
const bcrypt = require('bcryptjs');
const db = require('../config/db');

async function createAdmin({ phone, password, name = 'MATIRA Admin', district = 'Dhaka', email = null }) {
    if (!/^01\d{9}$/.test(String(phone || ''))) {
        throw new Error('Phone must be an 11-digit Bangladeshi number starting with 01');
    }
    if (!password || String(password).length < 8) {
        throw new Error('Password must be at least 8 characters');
    }

    const [existing] = await db.query('SELECT id, role FROM users WHERE phone = ?', [phone]);
    if (existing.length) {
        throw new Error(`A user with phone ${phone} already exists (role: ${existing[0].role})`);
    }

    const password_hash = await bcrypt.hash(password, await bcrypt.genSalt(10));
    const [result] = await db.query(
        `INSERT INTO users (full_name, phone, email, password_hash, role, district)
         VALUES (?, ?, ?, ?, 'admin', ?)`,
        [name, phone, email, password_hash, district]);
    return result.insertId;
}

// Read "--key value" pairs from the command line
function parseArgs(argv) {
    const args = {};
    for (let i = 0; i < argv.length; i++) {
        if (argv[i].startsWith('--')) args[argv[i].slice(2)] = argv[i + 1];
    }
    return args;
}

if (require.main === module) {
    const args = parseArgs(process.argv.slice(2));
    createAdmin(args)
        .then(id => console.log(`✅ Admin created (user id ${id}). Sign in at /pages/login.html with phone ${args.phone}.`))
        .catch(err => { console.error('❌ ' + err.message); process.exitCode = 1; })
        .finally(() => db.end());
}

module.exports = { createAdmin };
