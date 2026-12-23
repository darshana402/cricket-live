// Made-up teams and players.
const squads: Record<string, string[]> = {
  'River Hawks': ['Arjun Rao', 'Dev Malik', 'Kiran Sethi', 'Rohan Das', 'Nikhil Iyer', 'Sameer Khan', 'Vivek Nair', 'Aman Gill', 'Farhan Ali', 'Tarun Bose', 'Manish Roy'],
  'Coastal Kings': ['Ishaan Mehta', 'Rahul Pillai', 'Yash Verma', 'Karthik Menon', 'Harsh Jain', 'Sahil Dutta', 'Naveen Reddy', 'Ajay Thakur', 'Imran Shaikh', 'Deepak Sen', 'Gautam Kulkarni'],
  'Hill Strikers': ['Aditya Joshi', 'Mohit Arora', 'Pranav Shetty', 'Suresh Babu', 'Varun Kapoor', 'Ankit Saxena', 'Rajat Chawla', 'Vinay Hegde', 'Zaid Ahmed', 'Lokesh Yadav', 'Omkar Patil'],
  'Desert Chargers': ['Kunal Bhatt', 'Siddharth Ghosh', 'Akash Mishra', 'Piyush Tiwari', 'Ramesh Naik', 'Tushar Pawar', 'Uday Chauhan', 'Bharat Negi', 'Junaid Mirza', 'Mayank Dubey', 'Prakash Lal'],
};

export const squadFor = (team: string) =>
  squads[team] ?? Array.from({ length: 11 }, (_, i) => `${team} Player ${i + 1}`);
