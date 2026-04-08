/*
 * Complete this script so that it is able to add a superuser to the database
 * Usage example: 
 *   node prisma/createsu.js clive123 clive.su@mail.utoronto.ca SuperUser123!
 */
const {PrismaClient} = require('@prisma/client');
const bcrypt = require('bcrypt');

const prisma = new PrismaClient();

async function main() {
    // let args = process.argv.slice(2);
    // if (args[0] === '--') args = args.slice(1);
    // const [email, password] = args;
    const [_, email, password] = process.argv.slice(2);

    if (!email || !password) {
        console.error("Usage: node prisma/createsu.js -- <email> <password>");
        process.exit(1);
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    // Create admin account
    const admin = await prisma.account.create({
        data: {
            email,
            password: hashedPassword,
            role: 'administrator',
            activated: true,
            admin: { create: {} }
        }
    });

    console.log('Administrator created:', admin);

}

main().catch((e) => {
    console.error(e);
    process.exit(1);
})
.finally(() => prisma.$disconnect());