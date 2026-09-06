# PathForge

A personalized learning roadmap platform that helps learners create
structured week-by-week learning plans and track their progress.

## Features

- Personalized learning roadmaps
- Skill-level based planning
- Week-by-week learning tasks
- Progress and streak tracking
- Monthly milestones
- User authentication
- Roadmap regeneration
- REST API based architecture

## Tech Stack

- Frontend: React
- Backend: Node.js, Express.js
- Database: Oracle
- Database Programming: PL/SQL

## Architecture

React → Express/Node.js → Oracle Database

## Project Structure

backend/
├── routes/
├── services/
├── middleware/
└── db/

database/
├── schema
├── PL/SQL packages
└── triggers

frontend/
└── React application

## Database

The application uses Oracle Database to manage:

- Users
- Learning interests
- Roadmaps
- Weekly tasks
- Monthly milestones
- Progress logs

PL/SQL packages are used for authentication and roadmap operations,
while triggers automate progress-related updates.

## Getting Started

### Backend

```bash
cd backend
npm install
npm start
