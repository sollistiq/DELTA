// Delta · Verbindung zu Supabase (öffentliche Werte, dürfen im Browser stehen)
// Der Service-Role-/Secret-Key gehört NIE hierher.
window.DELTA_KONFIG = {
  supabaseUrl: 'https://miaafrnqcqjxmjkosjer.supabase.co',
  supabaseKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1pYWFmcm5xY3FqeG1qa29zamVyIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYzMTY0NDUsImV4cCI6MjExMTg5MjQ0NX0.B1jvGraMjmoQeXVOONgEfbBY7BRdOY0qcaMQ9QjO9bY',
  // Stufe 1: nur Administratoren von Soll-Ist-IQ melden sich an; Mandantenzugänge folgen mit Stufe 2
  nurAdministratoren: true
};
