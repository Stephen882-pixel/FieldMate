import pg from 'pg';

/** Gives every test run a fresh, empty database next to the development one. */
export default async function setup() {
  const client = new pg.Client('postgres://fieldmate:fieldmate@localhost:5437/fieldmate');
  await client.connect();
  await client.query('DROP DATABASE IF EXISTS fieldmate_test WITH (FORCE)');
  await client.query('CREATE DATABASE fieldmate_test');
  await client.end();
}
