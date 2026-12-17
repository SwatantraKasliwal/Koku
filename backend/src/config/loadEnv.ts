import net from 'net';
import path from 'path';
import dotenv from 'dotenv';

// One .env at the project root serves local dev and Docker Compose. Real environment
// variables win, and inside a container the file simply isn't there.
dotenv.config({ path: path.resolve(__dirname, '../../../.env'), quiet: true });

// Node drops a connection attempt after 250 ms when a host has several addresses.
// A hosted database on another continent often needs longer, which showed up as
// random ETIMEDOUT errors.
net.setDefaultAutoSelectFamilyAttemptTimeout(5000);
