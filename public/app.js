// Runs the resume editor, public resume pages, and the directory in the browser.
import { initializeAuth } from './auth.js';

const form = document.querySelector('#resume-form');
const formStatus = document.querySelector('#form-status');
const editor = document.querySelector('#editor');
const resumePanel = document.querySelector('#resume-panel');
const resumeHeading = document.querySelector('#resume-heading');
const profileForm = document.querySelector('#profile-form');
const profileFields = document.querySelector('#profile-fields');
const displayName = document.querySelector('#display-name');
const saveDisplayName = document.querySelector('#save-display-name');
const profileStatus = document.querySelector('#profile-status');
const resumeStatus = document.querySelector('#resume-status');
const resumeItems = document.querySelector('#resume-items');
const template = document.querySelector('#resume-item-template');
const submitButton = form.querySelector('button[type="submit"]');
const cancelEditButton = document.querySelector('#cancel-edit');
const fields = [...form.querySelectorAll('input[type="text"], input[type="number"], input[type="url"], textarea')];
const imageFile = document.querySelector('#image-file');
const imageId = document.querySelector('#image');
const imageCanvas = document.querySelector('#image-canvas');
const savedImage = document.querySelector('#saved-image');
const imageStatus = document.querySelector('#image-status');
const removeImageButton = document.querySelector('#remove-image');
const browseResumes = document.querySelector('#browse-resumes');
const myResume = document.querySelector('#my-resume');
const directoryHeading = document.querySelector('#directory-heading');
const directoryList = document.querySelector('#directory-list');
const directoryStatus = document.querySelector('#directory-status');
let editingId = null;
let busy = false;
let currentView = null;
let getAccessToken;

// Attach an Auth0 access token to requests that require sign-in.
async function authorizedFetch(url, options = {}) {
  if (!getAccessToken) throw new Error('Log in to manage your resume.');
  const headers = new Headers(options.headers);
  headers.set('Authorization', `Bearer ${await getAccessToken()}`);
  return fetch(url, { ...options, headers });
}

// Pause editing controls while a save, delete, or upload is in progress.
function setBusy(value) {
  busy = value;
  submitButton.disabled = value;
  cancelEditButton.disabled = value;
  imageFile.disabled = value;
  removeImageButton.disabled = value;
  displayName.disabled = value;
  saveDisplayName.disabled = value;
  for (const field of fields) field.disabled = value;
  for (const button of resumeItems.querySelectorAll('button')) button.disabled = value;
}

// Reset the editor to its empty add form and clear validation feedback.
function clearForm() {
  editingId = null;
  form.reset();
  imageId.value = '';
  showSavedImage();
  imageStatus.textContent = '';
  imageStatus.classList.remove('error');
  submitButton.textContent = 'Save';
  cancelEditButton.hidden = true;
  for (const field of fields) {
    field.setCustomValidity('');
    field.removeAttribute('aria-invalid');
    document.getElementById(`${field.id}-error`).textContent = '';
  }
}

// Fill the form with an existing experience so its owner can update it.
function editItem(item) {
  if (busy || !currentView?.isMyResume) return;
  clearForm();
  editingId = item._id;
  for (const field of fields) field.value = item[field.name] ?? '';
  imageId.value = item.image ?? '';
  showSavedImage();
  submitButton.textContent = 'Save changes';
  cancelEditButton.hidden = false;
  formStatus.textContent = 'Editing experience.';
  fields[0].focus();
}

// Leave edit mode and return keyboard focus to the first field.
cancelEditButton.addEventListener('click', () => {
  clearForm();
  formStatus.textContent = 'Edit cancelled.';
  fields[0].focus();
});

// Show the image attached to the form and clear any crop preview.
function showSavedImage() {
  imageCanvas.hidden = true;
  imageCanvas.getContext('2d').clearRect(0, 0, 640, 640);
  savedImage.hidden = !imageId.value;
  removeImageButton.hidden = !imageId.value;
  if (imageId.value) savedImage.src = `/api/image?id=${encodeURIComponent(imageId.value)}`;
  else savedImage.removeAttribute('src');
}

// Give the owner a way forward when an attached image cannot be loaded.
savedImage.addEventListener('error', () => {
  if (!imageId.value || savedImage.hidden) return;
  savedImage.hidden = true;
  imageStatus.textContent = 'Current image unavailable. You can replace or remove it.';
});

// Clear the form's image reference so the next save removes it from the experience.
removeImageButton.addEventListener('click', () => {
  if (busy) return;
  imageId.value = '';
  imageFile.value = '';
  showSavedImage();
  imageStatus.classList.remove('error');
  imageStatus.textContent = 'Image removed from the form. Save the experience to keep this change.';
});

// Crop the selected image, upload it with the account token, and keep its ID for saving.
imageFile.addEventListener('change', async () => {
  const file = imageFile.files[0];
  if (busy || !file) return;
  setBusy(true);
  imageStatus.textContent = 'Preparing and uploading image…';
  imageStatus.classList.remove('error');
  let objectUrl;
  try {
    objectUrl = URL.createObjectURL(file);
    const image = new Image();
    image.src = objectUrl;
    await image.decode();
    if (!image.naturalWidth || !image.naturalHeight) throw new Error('Choose a readable image.');

    const size = 640;
    const scale = Math.max(size / image.naturalWidth, size / image.naturalHeight);
    const width = image.naturalWidth * scale;
    const height = image.naturalHeight * scale;
    const context = imageCanvas.getContext('2d');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, size, size);
    context.drawImage(image, (size - width) / 2, (size - height) / 2, width, height);
    savedImage.hidden = true;
    imageCanvas.hidden = false;

    const blob = await new Promise((resolve) => imageCanvas.toBlob(resolve, 'image/jpeg', 0.85));
    if (!blob) throw new Error('Unable to export the image. Please choose it again.');
    if (blob.size > 2 * 1024 * 1024) throw new Error('The cropped image is too large. Choose another image.');

    const upload = new FormData();
    upload.append('file', blob, 'image.jpg');
    const response = await authorizedFetch('/api/image', { method: 'POST', body: upload });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error || 'Unable to upload the image. Please choose it again.');
    if (typeof body.id !== 'string' || !body.id) throw new Error('Upload returned no image ID. Please try again.');
    imageId.value = body.id;
    removeImageButton.hidden = false;
    imageStatus.textContent = 'Image uploaded. Save the experience to keep it.';
  } catch (error) {
    showSavedImage();
    imageStatus.classList.add('error');
    imageStatus.textContent = error.name === 'EncodingError'
      ? 'Unable to read this image. Choose a browser-supported image.'
      : error.message || 'Unable to upload the image. Please choose it again.';
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    imageFile.value = '';
    setBusy(false);
  }
});

// Use the browser's form rules and show feedback next to the field.
function validateField(field) {
  if (field.type === 'text' || field.tagName === 'TEXTAREA') {
    field.setCustomValidity(field.validity.valueMissing || field.value.trim() ? '' : 'Enter a value that is not just whitespace.');
  }
  const valid = field.checkValidity();
  document.getElementById(`${field.id}-error`).textContent = valid ? '' : field.validationMessage;
  if (valid) field.removeAttribute('aria-invalid');
  else field.setAttribute('aria-invalid', 'true');
  return valid;
}

for (const field of fields) {
  field.addEventListener('input', () => validateField(field));
  field.addEventListener('blur', () => validateField(field));
}

// Fill the template for each experience. Editing controls belong to My resume.
function renderItems(items, isMyResume) {
  const fragment = document.createDocumentFragment();
  for (const item of items) {
    const node = template.content.cloneNode(true);
    node.querySelector('article').dataset.itemId = item._id;
    node.querySelector('.job-title').textContent = item.job_title;
    node.querySelector('.employer').textContent = item.employer;
    node.querySelector('.dates').textContent = `${item.start_year} – ${item.end_year ?? 'Present'}`;
    node.querySelector('.accomplishment').textContent = item.accomplishment;
    if (item.url) {
      const url = node.querySelector('.item-url');
      const link = url.querySelector('a');
      link.textContent = item.url;
      // Only web addresses become clickable links.
      if (/^https?:\/\//i.test(item.url)) link.href = item.url;
      url.hidden = false;
    }
    if (item.image) {
      node.querySelector('.experience-media').hidden = false;
      const image = node.querySelector('.experience-image');
      image.alt = `Image for ${item.job_title} at ${item.employer}`;
      image.addEventListener('error', () => {
        image.hidden = true;
        image.nextElementSibling.hidden = false;
      });
      image.src = `/api/image?id=${encodeURIComponent(item.image)}`;
      image.hidden = false;
    }
    if (isMyResume) {
      const editButton = node.querySelector('.edit-item');
      const deleteButton = node.querySelector('.delete-item');
      editButton.setAttribute('aria-label', `Edit ${item.job_title} at ${item.employer}`);
      deleteButton.setAttribute('aria-label', `Delete ${item.job_title} at ${item.employer}`);
      editButton.disabled = busy;
      deleteButton.disabled = busy;
      editButton.addEventListener('click', () => editItem(item));
      deleteButton.addEventListener('click', () => deleteItem(item, deleteButton.closest('article')));
    } else {
      node.querySelector('.item-actions').remove();
    }
    fragment.append(node);
  }
  resumeItems.replaceChildren(fragment);
}

// Fetch the selected resume and update its status.
async function loadItems(view) {
  const { isMyResume, resumeId } = view;
  resumeStatus.textContent = 'Loading experiences…';
  try {
    const response = isMyResume
      ? await authorizedFetch('/api/resume-items?mine=1')
      : await fetch(`/api/resume-items?resume=${encodeURIComponent(resumeId)}`);
    const body = await response.json();
    // A slow response for the previous resume must stay off the current page.
    if (view !== currentView) return false;
    if (!response.ok) throw new Error(body.error || 'Unable to load experiences.');
    const items = isMyResume ? body.items : body;
    renderItems(items, isMyResume);
    resumeStatus.textContent = items.length ? '' : 'No experiences yet.';
    return true;
  } catch (error) {
    if (view === currentView) {
      resumeStatus.textContent = error.message || 'Unable to load experiences. Reload the page to try again.';
    }
    return false;
  }
}

// List the published resumes visitors can open without signing in.
async function loadDirectory() {
  try {
    const response = await fetch('/api/resume-items?directory=1');
    if (!response.ok) throw new Error('Directory request failed');
    const resumes = await response.json();
    const entries = resumes.map(resume => {
      const entry = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'text-button';
      button.textContent = resume.displayName || `${resume.job_title} at ${resume.employer}`;
      button.addEventListener('click', () => showResume({ isMyResume: false, resumeId: resume.id }));
      entry.append(button);
      return entry;
    });
    directoryList.replaceChildren(...entries);
    directoryStatus.textContent = resumes.length ? '' : 'No public resumes yet.';
  } catch {
    directoryStatus.textContent = 'Unable to load the resume directory.';
  }
}

// The browser reads only the name the owner chose to publish.
async function loadProfile(view) {
  const { isMyResume, resumeId } = view;
  try {
    const response = isMyResume
      ? await authorizedFetch('/api/resume-profile')
      : await fetch(`/api/resume-profile?resume=${encodeURIComponent(resumeId)}`);
    if (!response.ok) throw new Error('Profile request failed');
    const profile = await response.json();
    if (view !== currentView) return;
    if (isMyResume) displayName.value = profile.displayName;
    else if (profile.displayName) resumeHeading.textContent = profile.displayName;
  } catch {
    if (isMyResume && view === currentView) {
      profileStatus.textContent = 'Could not load your public name. You can enter and save a new one.';
    }
  } finally {
    if (isMyResume && view === currentView) profileFields.disabled = false;
  }
}

// Save the name separately from the experiences on this resume.
profileForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (busy || profileFields.disabled || !currentView?.isMyResume) return;
  const view = currentView;
  setBusy(true);
  profileStatus.textContent = 'Saving display name…';
  try {
    const response = await authorizedFetch('/api/resume-profile', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName: displayName.value })
    });
    const profile = await response.json();
    if (!response.ok) throw new Error(profile.error || 'Could not save the display name.');
    if (currentView?.isMyResume) displayName.value = profile.displayName;
    if (view === currentView) {
      profileStatus.textContent = profile.displayName ? 'Public display name saved.' : 'Public display name removed.';
    }
    await loadDirectory();
  } catch (error) {
    if (view === currentView) profileStatus.textContent = error.message || 'Could not save the display name.';
  } finally {
    setBusy(false);
  }
});

// Confirm the deletion, send it with the account token, and refresh the resume.
async function deleteItem(item, article) {
  if (busy || !confirm(`Delete ${item.job_title} at ${item.employer}?`)) return;
  const view = currentView;
  setBusy(true);
  resumeStatus.textContent = 'Deleting experience…';
  try {
    const response = await authorizedFetch(`/api/resume-item?id=${encodeURIComponent(item._id)}`, { method: 'DELETE' });
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw new Error(body.error || 'Unable to delete the experience. Please try again.');
    }
    article.remove();
    if (view === currentView && editingId === item._id) {
      clearForm();
      formStatus.textContent = 'The experience you were editing was deleted.';
    }
    const refreshed = currentView?.isMyResume && await loadItems(currentView);
    if (view === currentView && refreshed) {
      resumeStatus.textContent = resumeItems.children.length ? 'Experience deleted.' : 'Experience deleted. No experiences yet.';
    } else if (view === currentView) {
      resumeStatus.textContent = 'Experience deleted, but the resume could not be refreshed.';
    }
    await loadDirectory();
  } catch (error) {
    if (view === currentView) resumeStatus.textContent = error.message || 'Unable to delete the experience. Please try again.';
  } finally {
    setBusy(false);
  }
}

// Validate the form and send an authenticated create or update request.
form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (busy || !currentView?.isMyResume) return;
  const view = currentView;
  formStatus.textContent = '';
  const validity = fields.map(validateField);
  if (validity.includes(false)) {
    fields[validity.indexOf(false)].focus();
    return;
  }

  const data = Object.fromEntries(new FormData(form));
  if (!data.end_year) delete data.end_year;
  if (!data.image) delete data.image;
  if (!data.url) delete data.url;
  const isEditing = editingId !== null;
  const url = isEditing ? `/api/resume-item?id=${encodeURIComponent(editingId)}` : '/api/resume-item';
  setBusy(true);
  formStatus.textContent = 'Saving experience…';
  try {
    const response = await authorizedFetch(url, {
      method: isEditing ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw new Error(body.error || 'Unable to save the experience. Please try again.');
    }
    if (view === currentView) {
      if (isEditing) {
        for (const article of resumeItems.querySelectorAll('article')) {
          if (article.dataset.itemId === editingId) article.remove();
        }
      }
      clearForm();
      formStatus.textContent = isEditing ? 'Experience updated.' : 'Experience saved.';
    }
    if (currentView?.isMyResume) {
      const refreshed = await loadItems(currentView);
      if (!refreshed && view === currentView) {
        formStatus.textContent = 'Experience saved, but the resume could not be refreshed.';
      }
    }
    await loadDirectory();
  } catch (error) {
    if (view === currentView) formStatus.textContent = error.message || 'Unable to save the experience. Please try again.';
  } finally {
    setBusy(false);
  }
});

// Return to the directory without leaving this page.
function showDirectory() {
  currentView = null;
  editor.hidden = true;
  resumePanel.hidden = true;
  resumeItems.replaceChildren();
  directoryHeading.focus();
}

// Pick the resume to show. The directory passes a public ID, and My resume uses the token.
function showResume(view) {
  const { isMyResume, resumeId } = view;
  if (isMyResume && !getAccessToken) return;
  if (currentView?.isMyResume === isMyResume && currentView.resumeId === resumeId) {
    resumeHeading.focus();
    return;
  }
  currentView = view;
  editor.hidden = !isMyResume;
  resumePanel.hidden = false;
  resumeItems.replaceChildren();
  resumeHeading.textContent = isMyResume ? 'My resume' : 'Public resume';
  resumeHeading.focus();
  if (isMyResume) {
    clearForm();
    formStatus.textContent = '';
    displayName.value = '';
    profileStatus.textContent = '';
    profileFields.disabled = true;
  }
  void loadItems(view);
  void loadProfile(view);
}

browseResumes.addEventListener('click', showDirectory);
myResume.addEventListener('click', () => showResume({ isMyResume: true }));

// Let visitors browse the directory while Auth0 checks for a session.
void loadDirectory();
try {
  const session = await initializeAuth();
  getAccessToken = session?.getAccessToken;
  if (session?.loggedInNow) showResume({ isMyResume: true });
} catch {
  document.querySelector('#auth-status').textContent = 'Could not start sign-in. If you’re working locally, use npm run dev and reload the page.';
}
