import { useState } from "react";
import ModalLayout from "./shared/ModalLayout";
import { changeTempPassword } from "../services/api";
import { showSuccess, showError } from "../services/alerts";

export default function ChangePasswordModal({
  isOpen,
  onClose,
  user,
  onPasswordChanged,
}) {
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  const resetForm = () => {
    setNewPassword("");
    setConfirmPassword("");
  };

  const sendForm = async (e) => {
    e.preventDefault();

    // Validate inputs
    if (newPassword.length < 6) {
      showError("Password must be at least 6 characters long");
      return;
    }

    if (newPassword !== confirmPassword) {
      showError("Passwords do not match");
      return;
    }

    setIsLoading(true);

    try {
      const response = await changeTempPassword(user.id, newPassword);
      const updatedUser = response.user;

      // Update logged user info
      localStorage.setItem("user", JSON.stringify(updatedUser));

      showSuccess("Password updated successfully!");
      resetForm();

      if (onPasswordChanged) {
        onPasswordChanged(updatedUser);
      }
      onClose();
    } catch (err) {
      showError(err.message || "Error updating password");
    } finally {
      setIsLoading(false);
    }
  };

  const closeModal = () => {
    // Enforce change before closing when using a temp password
    if (user?.is_temp_password) {
      showError("You must create a new password to continue");
      return;
    }
    onClose();
  };

  return (
    <ModalLayout
      isOpen={isOpen}
      onClose={closeModal}
      title="Create Your Password"
      showCloseButton={!user?.is_temp_password}
      size="compact"
      footer={
        <button
          type="submit"
          form="passwordForm"
          className="submitBtn"
          disabled={isLoading}
        >
          {isLoading ? "Updating..." : "Create Password"}
        </button>
      }
    >
      <div className="formContainer">
        <div className="infoBox">
          <p>
            {user?.is_temp_password
              ? "Welcome! You need to create your own password to continue."
              : "Change your current password"}
          </p>
        </div>

        <form id="passwordForm" onSubmit={sendForm}>
          <div className="formGroup">
            <label>New Password</label>
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              required
              minLength={6}
              placeholder="Minimum 6 characters"
              disabled={isLoading}
            />
          </div>

          <div className="formGroup">
            <label>Confirm Password</label>
            <input
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
              minLength={6}
              placeholder="Confirm your password"
              disabled={isLoading}
            />
          </div>
        </form>
      </div>
    </ModalLayout>
  );
}
