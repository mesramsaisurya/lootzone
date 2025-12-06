import { createClient } from '@supabase/supabase-js';

const supabaseUrl = 'https://muaczbtwrqvmsojiugts.supabase.co';
const supabaseAnonKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im11YWN6YnR3cnF2bXNvaml1Z3RzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjQ5MjUzNTUsImV4cCI6MjA4MDUwMTM1NX0.T34z5hscHSo3TrSWXZd8c_tZvtA7z_4D6eX7Fcxtg0g';

export const supabase = createClient(supabaseUrl, supabaseAnonKey);