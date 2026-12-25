// Real players, picked from each country's latest announced T20I squad (December 2026).
// The matches themselves are simulated. Order matters: the last five in a list are the bowlers.
const squads: Record<string, string[]> = {
  India: ['Abhishek Sharma', 'Vaibhav Sooryavanshi', 'Ishan Kishan', 'Shreyas Iyer', 'Tilak Varma', 'Naman Dhir', 'Shivam Dube', 'Axar Patel', 'Varun Chakravarthy', 'Arshdeep Singh', 'Mohammed Siraj'],
  Pakistan: ['Sahibzada Farhan', 'Saim Ayub', 'Fakhar Zaman', 'Hasan Nawaz', 'Khawaja Nafay', 'Abdul Samad', 'Shadab Khan', 'Naseem Shah', 'Salman Mirza', 'Abrar Ahmed', 'Sufiyan Moqim'],
  Nepal: ['Kushal Bhurtel', 'Arjun Saud', 'Dipendra Singh Airee', 'Kushal Malla', 'Sundeep Jora', 'Aarif Sheikh', 'Gulshan Jha', 'Sandeep Lamichhane', 'Nandan Yadav', 'Hemant Dhami', 'Shahab Alam'],
  Australia: ['Mitchell Marsh', 'Jake Fraser-McGurk', 'Sam Harper', 'Tim David', 'Mitch Owen', 'Jack Edwards', 'Nikhil Chaudhary', 'Xavier Bartlett', 'Ben Dwarshuis', 'Spencer Johnson', 'Adam Zampa'],
  'New Zealand': ['Finn Allen', 'Tim Seifert', 'Devon Conway', 'Mark Chapman', 'Glenn Phillips', 'Daryl Mitchell', 'Michael Bracewell', 'Mitchell Santner', 'Matt Henry', 'Lockie Ferguson', 'Jacob Duffy'],
};

export const squadFor = (team: string) =>
  squads[team] ?? Array.from({ length: 11 }, (_, i) => `${team} Player ${i + 1}`);
