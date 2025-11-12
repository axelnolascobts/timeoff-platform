import Swal from "sweetalert2";

// Success toast
export const showSuccess = (message) => {
  return Swal.fire({
    toast: true,
    position: "bottom-end",
    icon: "success",
    title: message,
    showConfirmButton: false,
    timer: 2000,
    timerProgressBar: true,
    background: "#fff",
    color: "#333",
    iconColor: "#28a745",
  });
};

// Error toast
export const showError = (message) => {
  return Swal.fire({
    toast: true,
    position: "bottom-end",
    icon: "error",
    title: message,
    showConfirmButton: false,
    timer: 3000,
    timerProgressBar: true,
    background: "#fff",
    color: "#333",
    iconColor: "#dc3545",
  });
};

// Warning toast
export const showWarning = (message) => {
  return Swal.fire({
    toast: true,
    position: "bottom-end",
    icon: "warning",
    title: message,
    showConfirmButton: false,
    timer: 2500,
    timerProgressBar: true,
    background: "#fff",
    color: "#333",
    iconColor: "#ffc107",
  });
};

// Info toast
export const showInfo = (message) => {
  return Swal.fire({
    toast: true,
    position: "bottom-end",
    icon: "info",
    title: message,
    showConfirmButton: false,
    timer: 2500,
    timerProgressBar: true,
    background: "#fff",
    color: "#333",
    iconColor: "#17a2b8",
  });
};

// Confirmation dialog
export const showConfirm = async (options = {}) => {
  const {
    title = "Are you sure?",
    text = "",
    confirmButtonText = "Yes",
    cancelButtonText = "Cancel",
    icon = "question",
    confirmButtonColor = "#38b872",
    cancelButtonColor = "#808080",
  } = options;

  const result = await Swal.fire({
    title,
    text,
    icon,
    showCancelButton: true,
    confirmButtonText,
    cancelButtonText,
    confirmButtonColor,
    cancelButtonColor,
    reverseButtons: true,
    focusCancel: true,
    width: "400px",
    padding: "1.5rem",
    customClass: {
      popup: "compact-alert",
      title: "compact-alert-title",
      content: "compact-alert-content",
      actions: "compact-alert-actions",
      confirmButton: "compact-confirm-btn",
      cancelButton: "compact-cancel-btn",
    },
    background: "#fff",
    color: "#171f5e",
    iconColor:
      icon === "warning"
        ? "#808080" 
        : icon === "question"
        ? "#171f5e" 
        : undefined,
  });

  return result.isConfirmed;
};

// Delete confirmation shortcut
export const showDeleteConfirm = async (itemName = "item") => {
  return showConfirm({
    title: `Delete ${itemName}?`,
    text: "This action cannot be undone.",
    confirmButtonText: "Delete",
    confirmButtonColor: "#808080",
    icon: "warning",
  });
};

// Loading dialog
export const showLoading = (message = "Loading...") => {
  return Swal.fire({
    title: message,
    allowEscapeKey: false,
    allowOutsideClick: false,
    showConfirmButton: false,
    willOpen: () => {
      Swal.showLoading();
    },
  });
};

// Close active alert
export const closeAlert = () => {
  Swal.close();
};

// Custom alert passthrough
export const showCustomAlert = (options) => {
  return Swal.fire(options);
};

// Customizable toast
export const showToast = (options = {}) => {
  const {
    icon = "success",
    title = "",
    position = "bottom-end",
    timer = 2000,
    showConfirmButton = false,
    timerProgressBar = true,
  } = options;

  return Swal.fire({
    toast: true,
    position,
    icon,
    title,
    showConfirmButton,
    timer,
    timerProgressBar,
    background: "#fff",
    color: "#333",
    ...options,
  });
};
