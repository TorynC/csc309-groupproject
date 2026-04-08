'use strict';

const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcrypt');

const prisma = new PrismaClient();

async function main() {
  const password = await bcrypt.hash('123123', 10);

  // ── Position Types ──────────────────────────────────────────────
  const positionNames = [
    { name: 'Dental Hygienist', description: 'Performs teeth cleanings and oral health assessments.' },
    { name: 'Dental Assistant', description: 'Assists dentists during procedures and manages patient records.' },
    { name: 'Receptionist', description: 'Manages front desk, appointments, and patient communication.' },
    { name: 'Sterilization Technician', description: 'Cleans and sterilizes dental instruments and equipment.' },
    { name: 'Orthodontic Assistant', description: 'Assists orthodontists with braces and aligner procedures.' },
    { name: 'Oral Surgery Assistant', description: 'Supports oral surgeons during extractions and implants.' },
    { name: 'Dental Lab Technician', description: 'Fabricates crowns, bridges, and dentures in the lab.' },
    { name: 'Office Manager', description: 'Oversees daily clinic operations and staff coordination.' },
    { name: 'Billing Specialist', description: 'Handles insurance claims and patient billing.' },
    { name: 'Radiology Technician', description: 'Takes and processes dental X-rays.' },
    { name: 'Periodontal Assistant', description: 'Assists periodontists with gum disease treatments.' },
    { name: 'Patient Coordinator', description: 'Guides patients through treatment plans and follow-ups.' },
  ];

  const positionTypes = [];
  for (const p of positionNames) {
    const pt = await prisma.positionType.create({ data: { ...p, hidden: false } });
    positionTypes.push(pt);
  }

  // ── Admin ────────────────────────────────────────────────────────
  await prisma.account.create({
    data: {
      email: 'admin1@csc309.utoronto.ca',
      password,
      role: 'administrator',
      activated: true,
      admin: { create: {} },
    },
  });

  // ── Businesses ───────────────────────────────────────────────────
  const businessData = [
    { name: 'Bahen Dental Clinic', owner: 'David Liu', phone: '416-978-2011', address: '40 St George St, Toronto, ON M5S 2E4', lon: -79.3981, lat: 43.6597, bio: 'A full-service dental clinic in downtown Toronto.' },
    { name: 'Harbourfront Smiles', owner: 'Sarah Chen', phone: '416-203-4455', address: '235 Queens Quay W, Toronto, ON M5J 2G8', lon: -79.3872, lat: 43.6387, bio: 'Modern dental practice with a view of Lake Ontario.' },
    { name: 'Midtown Dental Group', owner: 'James Park', phone: '416-483-7890', address: '1849 Yonge St, Toronto, ON M4S 1Y2', lon: -79.3935, lat: 43.6998, bio: 'Comprehensive dental care for families in midtown Toronto.' },
    { name: 'Scarborough Oral Health', owner: 'Linda Wang', phone: '416-755-3300', address: '3050 Lawrence Ave E, Scarborough, ON M1P 2V2', lon: -79.2588, lat: 43.7536, bio: 'Affordable dental services serving the Scarborough community.' },
    { name: 'Etobicoke Dental Centre', owner: 'Michael Brown', phone: '416-621-5500', address: '900 Dixon Rd, Etobicoke, ON M9W 1J9', lon: -79.5680, lat: 43.7089, bio: 'Experienced team providing preventive and restorative dental care.' },
    { name: 'North York Smiles', owner: 'Amy Zhang', phone: '416-225-8800', address: '4789 Yonge St, North York, ON M2N 0G3', lon: -79.4128, lat: 43.7621, bio: 'Friendly dental clinic focused on patient comfort.' },
    { name: 'Annex Dental Studio', owner: 'Peter Nguyen', phone: '416-964-2200', address: '321 Bloor St W, Toronto, ON M5S 1W7', lon: -79.4025, lat: 43.6674, bio: 'Boutique dental studio with personalized care in the Annex.' },
    { name: 'Leslieville Family Dentistry', owner: 'Karen Smith', phone: '416-469-7700', address: '985 Queen St E, Toronto, ON M4M 1K1', lon: -79.3418, lat: 43.6614, bio: 'Family-focused dental practice in the heart of Leslieville.' },
    { name: 'Liberty Village Dental', owner: 'Tom Wilson', phone: '416-537-9900', address: '171 East Liberty St, Toronto, ON M6K 3P6', lon: -79.4228, lat: 43.6389, bio: 'Contemporary dental office serving the Liberty Village community.' },
    { name: 'Yorkville Dental Spa', owner: 'Helen Zhao', phone: '416-920-6600', address: '55 Avenue Rd, Toronto, ON M5R 3L2', lon: -79.3951, lat: 43.6741, bio: 'Luxury dental spa offering cosmetic and general dentistry.' },
    { name: 'Rosedale Dental', owner: 'Robert Kim', phone: '416-921-3300', address: '1 Rosedale Rd, Toronto, ON M4W 1Y9', lon: -79.3823, lat: 43.6821, bio: 'Premium dental services in the prestigious Rosedale neighbourhood.' },
    { name: 'Kensington Dental Co-op', owner: 'Maria Garcia', phone: '416-593-4400', address: '214 Augusta Ave, Toronto, ON M5T 2L5', lon: -79.4012, lat: 43.6557, bio: 'Community-oriented dental co-op in Kensington Market.' },
  ];

  const businessAccounts = [];
  for (let i = 0; i < businessData.length; i++) {
    const d = businessData[i];
    const account = await prisma.account.create({
      data: {
        email: `business${i + 1}@csc309.utoronto.ca`,
        password,
        role: 'business',
        activated: true,
        business: {
          create: {
            businessName: d.name,
            ownerName: d.owner,
            phoneNumber: d.phone,
            postalAddress: d.address,
            lon: d.lon,
            lat: d.lat,
            biography: d.bio,
            verified: i < 8,
          },
        },
      },
      include: { business: true },
    });
    businessAccounts.push(account);
  }

  // ── Regular Users ────────────────────────────────────────────────
  const userData = [
    { first: 'Alice', last: 'Johnson', phone: '647-111-0001', address: '10 Elm St, Toronto, ON' },
    { first: 'Bob', last: 'Martinez', phone: '647-111-0002', address: '22 Oak Ave, Toronto, ON' },
    { first: 'Carol', last: 'Thompson', phone: '647-111-0003', address: '33 Pine Rd, Toronto, ON' },
    { first: 'Dan', last: 'White', phone: '647-111-0004', address: '44 Maple Dr, Toronto, ON' },
    { first: 'Eva', last: 'Harris', phone: '647-111-0005', address: '55 Cedar Blvd, Toronto, ON' },
    { first: 'Frank', last: 'Lewis', phone: '647-111-0006', address: '66 Birch St, Toronto, ON' },
    { first: 'Grace', last: 'Walker', phone: '647-111-0007', address: '77 Spruce Ave, Toronto, ON' },
    { first: 'Henry', last: 'Hall', phone: '647-111-0008', address: '88 Willow Rd, Toronto, ON' },
    { first: 'Iris', last: 'Allen', phone: '647-111-0009', address: '99 Poplar Dr, Toronto, ON' },
    { first: 'Jack', last: 'Young', phone: '647-111-0010', address: '100 Ash Blvd, Toronto, ON' },
    { first: 'Karen', last: 'King', phone: '647-111-0011', address: '111 Walnut St, Toronto, ON' },
    { first: 'Leo', last: 'Wright', phone: '647-111-0012', address: '122 Chestnut Ave, Toronto, ON' },
    { first: 'Mia', last: 'Scott', phone: '647-111-0013', address: '133 Hazel Rd, Toronto, ON' },
    { first: 'Noah', last: 'Green', phone: '647-111-0014', address: '144 Hickory Dr, Toronto, ON' },
    { first: 'Olivia', last: 'Baker', phone: '647-111-0015', address: '155 Magnolia Blvd, Toronto, ON' },
    { first: 'Paul', last: 'Adams', phone: '647-111-0016', address: '166 Sycamore St, Toronto, ON' },
    { first: 'Quinn', last: 'Nelson', phone: '647-111-0017', address: '177 Juniper Ave, Toronto, ON' },
    { first: 'Rachel', last: 'Carter', phone: '647-111-0018', address: '188 Larch Rd, Toronto, ON' },
    { first: 'Sam', last: 'Mitchell', phone: '647-111-0019', address: '199 Fir Dr, Toronto, ON' },
    { first: 'Tina', last: 'Perez', phone: '647-111-0020', address: '200 Redwood Blvd, Toronto, ON' },
    { first: 'Uma', last: 'Roberts', phone: '647-111-0021', address: '211 Cypress St, Toronto, ON' },
    { first: 'Victor', last: 'Turner', phone: '647-111-0022', address: '222 Sequoia Ave, Toronto, ON' },
  ];

  const userAccounts = [];
  for (let i = 0; i < userData.length; i++) {
    const d = userData[i];
    const account = await prisma.account.create({
      data: {
        email: `regular${i + 1}@csc309.utoronto.ca`,
        password,
        role: 'regular',
        activated: true,
        user: {
          create: {
            firstName: d.first,
            lastName: d.last,
            phoneNumber: d.phone,
            postalAddress: d.address,
            birthday: '1990-01-01',
            available: true,
            lastActive: new Date(),
          },
        },
      },
      include: { user: true },
    });
    userAccounts.push(account);
  }

  // ── Qualifications ───────────────────────────────────────────────
  const qualData = [
    { user: 0, pt: 0, status: 'approved', note: 'Excellent hygienist with 5 years experience.' },
    { user: 1, pt: 1, status: 'approved', note: 'Certified dental assistant.' },
    { user: 2, pt: 2, status: 'approved', note: 'Experienced receptionist.' },
    { user: 3, pt: 0, status: 'approved', note: 'RDH with 3 years experience.' },
    { user: 4, pt: 1, status: 'approved', note: 'Skilled assistant.' },
    { user: 5, pt: 3, status: 'approved', note: 'Certified sterilization tech.' },
    { user: 6, pt: 4, status: 'approved', note: 'Orthodontic assistant experience.' },
    { user: 7, pt: 0, status: 'approved', note: 'RDH licensed in Ontario.' },
    { user: 8, pt: 2, status: 'approved', note: 'Front desk specialist.' },
    { user: 9, pt: 1, status: 'approved', note: 'DA with radiology cert.' },
    { user: 10, pt: 5, status: 'approved', note: 'Oral surgery experience.' },
    { user: 11, pt: 6, status: 'approved', note: 'Lab tech with 4 years experience.' },
    { user: 12, pt: 0, status: 'submitted', note: 'Applied for hygienist role.' },
    { user: 13, pt: 1, status: 'submitted', note: 'Awaiting document review.' },
    { user: 14, pt: 2, status: 'submitted', note: 'New applicant.' },
    { user: 15, pt: 3, status: 'rejected', note: 'Missing certification.' },
    { user: 16, pt: 4, status: 'rejected', note: 'Incomplete documents.' },
    { user: 17, pt: 0, status: 'created', note: '' },
    { user: 18, pt: 1, status: 'created', note: '' },
    { user: 19, pt: 2, status: 'created', note: '' },
    { user: 0, pt: 1, status: 'approved', note: 'Secondary qualification.' },
    { user: 1, pt: 0, status: 'approved', note: 'Cross-trained.' },
    { user: 3, pt: 2, status: 'approved', note: 'Also receptionist trained.' },
    { user: 4, pt: 3, status: 'submitted', note: 'Applying for sterilization.' },
    // Cover pt 7–11 so jobs using those position types have discoverable candidates
    { user: 5,  pt: 7,  status: 'approved', note: 'Office manager experience.' },
    { user: 6,  pt: 7,  status: 'approved', note: 'Clinic operations background.' },
    { user: 7,  pt: 8,  status: 'approved', note: 'Insurance billing specialist.' },
    { user: 8,  pt: 8,  status: 'approved', note: 'Dental billing certified.' },
    { user: 9,  pt: 9,  status: 'approved', note: 'Billing and coding expert.' },
    { user: 10, pt: 9,  status: 'approved', note: 'Radiology technician certified.' },
    { user: 11, pt: 10, status: 'approved', note: 'Periodontal treatment experience.' },
    { user: 12, pt: 11, status: 'approved', note: 'Patient coordination background.' },
    { user: 13, pt: 10, status: 'approved', note: 'Gum disease treatment trained.' },
    { user: 14, pt: 11, status: 'approved', note: 'Treatment plan coordinator.' },
  ];

  const qualifications = [];
  for (const q of qualData) {
    const qual = await prisma.qualification.create({
      data: {
        userId: userAccounts[q.user].id,
        positionTypeId: positionTypes[q.pt].id,
        status: q.status,
        note: q.note,
      },
    });
    qualifications.push(qual);
  }

  // ── Jobs ─────────────────────────────────────────────────────────
  const past = (days) => new Date(Date.now() - days * 86400000);
  const may = (day, hourOffset = 0) => new Date(`2026-05-${String(day).padStart(2,'0')}T${String(9 + hourOffset).padStart(2,'0')}:00:00`);

  const jobData = [
    // open – all scheduled in May 2026 so they don't expire during grading
    { biz: 0,  pt: 0,  salMin: 35, salMax: 45, start: may(5),  end: may(5,8),  status: 'open' },
    { biz: 0,  pt: 1,  salMin: 25, salMax: 32, start: may(6),  end: may(6,8),  status: 'open' },
    { biz: 1,  pt: 0,  salMin: 37, salMax: 47, start: may(7),  end: may(7,8),  status: 'open' },
    { biz: 1,  pt: 2,  salMin: 20, salMax: 25, start: may(8),  end: may(8,8),  status: 'open' },
    { biz: 2,  pt: 0,  salMin: 36, salMax: 44, start: may(9),  end: may(9,8),  status: 'open' },
    { biz: 2,  pt: 3,  salMin: 22, salMax: 28, start: may(10), end: may(10,8), status: 'open' },
    { biz: 3,  pt: 1,  salMin: 24, salMax: 30, start: may(12), end: may(12,8), status: 'open' },
    { biz: 3,  pt: 4,  salMin: 26, salMax: 34, start: may(13), end: may(13,8), status: 'open' },
    { biz: 4,  pt: 0,  salMin: 38, salMax: 48, start: may(14), end: may(14,8), status: 'open' },
    { biz: 4,  pt: 2,  salMin: 20, salMax: 26, start: may(15), end: may(15,8), status: 'open' },
    { biz: 5,  pt: 5,  salMin: 30, salMax: 40, start: may(16), end: may(16,8), status: 'open' },
    { biz: 5,  pt: 0,  salMin: 35, salMax: 43, start: may(17), end: may(17,8), status: 'open' },
    { biz: 6,  pt: 1,  salMin: 24, salMax: 31, start: may(19), end: may(19,8), status: 'open' },
    { biz: 6,  pt: 6,  salMin: 28, salMax: 36, start: may(20), end: may(20,8), status: 'open' },
    { biz: 7,  pt: 0,  salMin: 36, salMax: 46, start: may(21), end: may(21,8), status: 'open' },
    { biz: 8,  pt: 0,  salMin: 37, salMax: 47, start: may(22), end: may(22,8), status: 'open' },
    { biz: 9,  pt: 1,  salMin: 25, salMax: 33, start: may(23), end: may(23,8), status: 'open' },
    { biz: 9,  pt: 3,  salMin: 22, salMax: 28, start: may(24), end: may(24,8), status: 'open' },
    { biz: 10, pt: 0,  salMin: 38, salMax: 48, start: may(26), end: may(26,8), status: 'open' },
    { biz: 10, pt: 4,  salMin: 26, salMax: 34, start: may(27), end: may(27,8), status: 'open' },
    { biz: 11, pt: 2,  salMin: 20, salMax: 27, start: may(28), end: may(28,8), status: 'open' },
    { biz: 11, pt: 7,  salMin: 28, salMax: 36, start: may(29), end: may(29,8), status: 'open' },
    { biz: 0,  pt: 8,  salMin: 22, salMax: 30, start: may(30), end: may(30,8), status: 'open' },
    // filled
    { biz: 0, pt: 0, salMin: 35, salMax: 45, start: past(10), end: past(9.5), status: 'filled', worker: 0 },
    { biz: 1, pt: 1, salMin: 25, salMax: 32, start: past(8),  end: past(7.5), status: 'filled', worker: 1 },
    { biz: 2, pt: 2, salMin: 20, salMax: 25, start: past(6),  end: past(5.5), status: 'filled', worker: 2 },
    { biz: 3, pt: 0, salMin: 37, salMax: 47, start: past(5),  end: past(4.5), status: 'filled', worker: 3 },
    { biz: 4, pt: 1, salMin: 24, salMax: 30, start: past(4),  end: past(3.5), status: 'filled', worker: 4 },
    // completed
    { biz: 0, pt: 0, salMin: 35, salMax: 45, start: past(20), end: past(19.5), status: 'completed', worker: 0 },
    { biz: 1, pt: 2, salMin: 20, salMax: 25, start: past(15), end: past(14.5), status: 'completed', worker: 2 },
    { biz: 2, pt: 1, salMin: 25, salMax: 32, start: past(12), end: past(11.5), status: 'completed', worker: 1 },
    // cancelled
    { biz: 5, pt: 0, salMin: 35, salMax: 43, start: past(3), end: past(2.5), status: 'cancelled' },
    { biz: 6, pt: 1, salMin: 24, salMax: 31, start: past(2), end: past(1.5), status: 'cancelled' },
  ];

  const jobs = [];
  for (const j of jobData) {
    const data = {
      status: j.status,
      salaryMin: j.salMin,
      salaryMax: j.salMax,
      startTime: j.start,
      endTime: j.end,
      businessId: businessAccounts[j.biz].id,
      positionTypeId: positionTypes[j.pt].id,
    };
    if (j.worker !== undefined) data.workerId = userAccounts[j.worker].id;
    jobs.push(await prisma.job.create({ data }));
  }

  // ── Interests ────────────────────────────────────────────────────
  // Indices used by negotiations below are annotated in comments
  const interestData = [
    // idx 0: mutual – leads to negotiation
    { user: 0,  job: 0,  candidate: true, business: true },
    // idx 1: candidate only
    { user: 0,  job: 2,  candidate: true, business: false },
    // idx 2: mutual – leads to negotiation
    { user: 1,  job: 1,  candidate: true, business: true },
    // idx 3: candidate only
    { user: 1,  job: 3,  candidate: true, business: false },
    // idx 4: mutual – leads to negotiation
    { user: 2,  job: 3,  candidate: true, business: true },
    // idx 5
    { user: 3,  job: 4,  candidate: true, business: true },
    // idx 6
    { user: 4,  job: 5,  candidate: true, business: false },
    // idx 7: mutual – leads to negotiation
    { user: 5,  job: 6,  candidate: true, business: true },
    // idx 8
    { user: 6,  job: 7,  candidate: true, business: false },
    // idx 9: mutual – leads to negotiation
    { user: 7,  job: 8,  candidate: true, business: true },
    // idx 10
    { user: 8,  job: 9,  candidate: true, business: false },
    // idx 11: mutual – leads to negotiation
    { user: 9,  job: 10, candidate: true, business: true },
    // idx 12
    { user: 10, job: 11, candidate: true, business: false },
    // idx 13: mutual – leads to negotiation
    { user: 11, job: 12, candidate: true, business: true },
    // idx 14
    { user: 12, job: 13, candidate: true, business: false },
    // idx 15
    { user: 13, job: 14, candidate: true, business: false },
    // idx 16: mutual – leads to negotiation
    { user: 14, job: 15, candidate: true, business: true },
    // idx 17: mutual – leads to negotiation
    { user: 0,  job: 16, candidate: true, business: true },
    // idx 18: mutual – leads to negotiation
    { user: 3,  job: 17, candidate: true, business: true },
    // idx 19: mutual – leads to negotiation
    { user: 6,  job: 18, candidate: true, business: true },
    // idx 20: mutual – leads to negotiation
    { user: 9,  job: 19, candidate: true, business: true },
    // idx 21: mutual – leads to negotiation
    { user: 12, job: 20, candidate: true, business: true },
    // Business-initiated invitations (candidate: null means user hasn't responded yet)
    { user: 2,  job: 0,  candidate: null, business: true },
    { user: 3,  job: 1,  candidate: null, business: true },
    { user: 4,  job: 2,  candidate: null, business: true },
    { user: 5,  job: 4,  candidate: null, business: true },
    { user: 6,  job: 5,  candidate: null, business: true },
    { user: 7,  job: 6,  candidate: null, business: true },
    { user: 8,  job: 7,  candidate: null, business: true },
    { user: 10, job: 8,  candidate: null, business: true },
    { user: 11, job: 9,  candidate: null, business: true },
    { user: 13, job: 10, candidate: null, business: true },
    { user: 15, job: 11, candidate: null, business: true },
    { user: 16, job: 12, candidate: null, business: true },
  ];

  const interests = [];
  for (const i of interestData) {
    interests.push(await prisma.interest.create({
      data: {
        userId: userAccounts[i.user].id,
        jobId: jobs[i.job].id,
        candidateInterest: i.candidate,
        businessInterest: i.business,
      },
    }));
  }

  // ── Negotiations ─────────────────────────────────────────────────
  const future = (days) => new Date(Date.now() + days * 86400000);

  // iIdx references the interestData array indices above
  const negData = [
    // completed (both accepted)
    { iIdx: 0,  user: 0,  job: 0,  candidate: 'accepted', business: 'accepted', status: 'completed', exp: -1 },
    // active – no decisions yet
    { iIdx: 2,  user: 1,  job: 1,  candidate: null,       business: null,       status: 'active', exp: 7 },
    // active – candidate accepted, business pending
    { iIdx: 4,  user: 2,  job: 3,  candidate: 'accepted', business: null,       status: 'active', exp: 7 },
    // active – business accepted, candidate pending
    { iIdx: 7,  user: 5,  job: 6,  candidate: null,       business: 'accepted', status: 'active', exp: 7 },
    // active – mutual accepted (will become completed)
    { iIdx: 9,  user: 7,  job: 8,  candidate: 'accepted', business: 'accepted', status: 'completed', exp: -2 },
    // active – no decisions
    { iIdx: 11, user: 9,  job: 10, candidate: null,       business: null,       status: 'active', exp: 7 },
    // active – candidate rejected
    { iIdx: 13, user: 11, job: 12, candidate: 'rejected', business: null,       status: 'cancelled', exp: -1 },
    // active – business accepted, candidate pending
    { iIdx: 16, user: 14, job: 15, candidate: null,       business: 'accepted', status: 'active', exp: 7 },
    // active – no decisions
    { iIdx: 17, user: 0,  job: 16, candidate: null,       business: null,       status: 'active', exp: 7 },
    // active – candidate accepted
    { iIdx: 18, user: 3,  job: 17, candidate: 'accepted', business: null,       status: 'active', exp: 7 },
    // active – both accepted
    { iIdx: 19, user: 6,  job: 18, candidate: 'accepted', business: 'accepted', status: 'completed', exp: -1 },
    // active – no decisions
    { iIdx: 20, user: 9,  job: 19, candidate: null,       business: null,       status: 'active', exp: 7 },
    // active – business rejected
    { iIdx: 21, user: 12, job: 20, candidate: null,       business: 'rejected', status: 'cancelled', exp: -1 },
  ];

  for (const n of negData) {
    await prisma.negotiation.create({
      data: {
        status: n.status,
        expiresAt: future(n.exp),
        candidateDecision: n.candidate,
        businessDecision: n.business,
        interestId: interests[n.iIdx].id,
        jobId: jobs[n.job].id,
        userId: userAccounts[n.user].id,
      },
    });
  }

  console.log('Seed complete.');
  console.log(`  ${positionTypes.length} position types`);
  console.log(`  1 admin (admin1@csc309.utoronto.ca)`);
  console.log(`  ${businessAccounts.length} businesses (business1-12@csc309.utoronto.ca)`);
  console.log(`  ${userAccounts.length} users (regular1-22@csc309.utoronto.ca)`);
  console.log(`  ${qualifications.length} qualifications`);
  console.log(`  ${jobs.length} jobs`);
  console.log(`  ${interests.length} interests (including 12 business-initiated invitations)`);
  console.log(`  13 negotiations`);
  console.log('\nAll passwords: 123123');
}

main()
  .catch(e => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
