// Made-up teams and players.
const squads: Record<string, string[]> = {
  India: ['Aarav Sharma', 'Vihaan Kapoor', 'Ishan Rao', 'Kabir Menon', 'Reyansh Iyer', 'Arnav Joshi', 'Dhruv Patel', 'Neil Verma', 'Ayaan Nair', 'Vivaan Singh', 'Rudra Das'],
  Pakistan: ['Hamza Qureshi', 'Bilal Sheikh', 'Usman Farooq', 'Danish Mirza', 'Saad Baig', 'Faizan Butt', 'Zeeshan Ali', 'Talha Raza', 'Arslan Javed', 'Owais Khan', 'Shayan Malik'],
  Nepal: ['Bibek Thapa', 'Sandesh Gurung', 'Prakash Karki', 'Anil Shrestha', 'Roshan Magar', 'Dipesh Rai', 'Kiran Adhikari', 'Suman Tamang', 'Nabin Basnet', 'Sagar Lama', 'Ramesh Pun'],
  Australia: ['Jack Harlow', 'Liam Porter', 'Noah Bennett', 'Ethan Cole', 'Lucas Hayward', 'Mason Reid', 'Cooper Lane', 'Riley Shaw', 'Hunter Blake', 'Archie Ward', 'Flynn Doyle'],
  'New Zealand': ['Oliver Kerr', 'Finn Mackay', 'Tama Rewi', 'George Sinclair', 'Leo Paterson', 'Niko Parata', 'Harvey Muir', 'Theo Fraser', 'Jasper Cowie', 'Manu Henare', 'Angus Bell'],
};

export const squadFor = (team: string) =>
  squads[team] ?? Array.from({ length: 11 }, (_, i) => `${team} Player ${i + 1}`);
