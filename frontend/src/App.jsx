import { BrowserRouter, Routes, Route } from 'react-router-dom';
import Navbar from './components/Navbar';
import Landing from './pages/public/Landing';
import Businesses from './pages/public/Businesses';
import BusinessProfile from './pages/public/BusinessProfile';
import BusinessJobDetail from './pages/business/BusinessJobDetail';
import BusinessAccountProfile from './pages/business/BusinessProfile';
import BusinessCandidates from './pages/business/BusinessCandidates';
import BusinessCandidateDetail from './pages/business/BusinessCandidateDetail';
import BusinessJobInterests from './pages/business/BusinessJobInterests';
import Register from './pages/auth/Register';
import ActivateAccount from './pages/auth/ActivateAccount';
import NotFound from './pages/public/NotFound';
import Login from './pages/auth/Login';
import UserProfile from './pages/user/UserProfile';
import AdminUsers from './pages/admin/AdminUsers';
import AdminBusinesses from './pages/admin/AdminBusinesses';
import AdminPositionTypes from './pages/admin/AdminPositionTypes';
import AdminQualificationRequests from './pages/admin/AdminQualificationRequests';
import Jobs from './pages/user/Jobs';
import AdminSystemConfig from './pages/admin/AdminSystemConfig';
import JobDetail from './pages/user/JobDetail';
import Qualifications from './pages/user/Qualifications';
import BusinessJobs from './pages/business/BusinessJobs';
import ForgotPassword from './pages/auth/ForgotPassword';
import Invitations from './pages/user/Invitations';
import ResetPassword from './pages/auth/ResetPassword';
import Interests from './pages/user/Interests';
import Negotiation from './pages/negotiation/Negotiation';

export default function App() {
  return (
    <BrowserRouter>
      <Navbar />
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/businesses" element={<Businesses />} />
        <Route path="/businesses/:id" element={<BusinessProfile />} />
        <Route path="/register" element={<Register />} />
        <Route path="/login" element={<Login />} />
        <Route path="/activate" element={<ActivateAccount />} />

        <Route path="/user/profile" element={<UserProfile />} />
        <Route path="/user/qualifications" element={<Qualifications />} />
        <Route path="/user/invitations" element={<Invitations />} />
        <Route path="/user/interests" element={<Interests />} />
        <Route path="/jobs" element={<Jobs />} />
        <Route path="/jobs/:id" element={<JobDetail />} />

        <Route path="/business/profile" element={<BusinessAccountProfile />} />
        <Route path="/business/jobs" element={<BusinessJobs />} />
        <Route path="/business/jobs/:id" element={<BusinessJobDetail />} />
        <Route path="/business/jobs/:jobId/candidates" element={<BusinessCandidates />} />
        <Route path="/business/jobs/:jobId/candidates/:userId" element={<BusinessCandidateDetail />} />
        <Route path="/business/jobs/:jobId/interests" element={<BusinessJobInterests />} />

        <Route path="/admin/users" element={<AdminUsers />} />
        <Route path="/admin/businesses" element={<AdminBusinesses />} />
        <Route path="/admin/position-types" element={<AdminPositionTypes />} />
        <Route path="/admin/qualifications" element={<AdminQualificationRequests />} />
        <Route path="/admin/system" element={<AdminSystemConfig />} />

        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/negotiation" element={<Negotiation />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </BrowserRouter>
  );
}
