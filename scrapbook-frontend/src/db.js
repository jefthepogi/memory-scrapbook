import Dexie from 'dexie';

// Create the database
export const db = new Dexie('ScrapbookLocalDB');

// Define the schema (indexes)
// We only index the ID. The 'pages' array will contain the heavy Base64 image data.
db.version(1).stores({
  journals: 'id, title, color'
});