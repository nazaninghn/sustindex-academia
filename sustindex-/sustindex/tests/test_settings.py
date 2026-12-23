"""How the settings turn out for a given environment, each loaded in a fresh interpreter."""
import json
import os
import subprocess
import sys

from django.conf import settings
from django.test import SimpleTestCase

HOST = 'sustindex-backend.onrender.com'
RENDER = {'RENDER': 'true', 'RENDER_EXTERNAL_HOSTNAME': HOST}
# The storages are asked from Django itself: it ignores a setting that it no longer knows.
CODE = """
import json, os
os.environ['DJANGO_SETTINGS_MODULE'] = 'sustindex.settings'
import django
from django.conf import settings as s
from django.core.files.storage import storages
django.setup()
values = {k: getattr(s, k, None) for k in ('DEBUG', 'ALLOWED_HOSTS', 'SECRET_KEY', 'SECURE_SSL_REDIRECT')}
values.update({name: type(storages[name]).__name__ for name in ('default', 'staticfiles')})
print(json.dumps(values))
"""


class SettingsForEnvironmentTest(SimpleTestCase):
    def load(self, **env):
        ours = ('DEBUG', 'SECRET_KEY', 'ALLOWED_HOSTS', 'RENDER', 'RENDER_EXTERNAL_HOSTNAME', 'UPLOADS_IN_DATABASE')
        base = {k: v for k, v in os.environ.items() if k not in ours}
        return subprocess.run([sys.executable, '-W', 'ignore', '-c', CODE], cwd=settings.BASE_DIR,
                              env={**base, **env}, capture_output=True, text=True)

    def values(self, **env):
        done = self.load(**env)
        self.assertEqual(done.returncode, 0, done.stderr)
        return json.loads(done.stdout.splitlines()[-1])

    def test_debug_cannot_be_switched_on_on_render(self):
        got = self.values(**RENDER, DEBUG='True', SECRET_KEY='k')
        self.assertIs(got['DEBUG'], False)
        self.assertIs(got['SECURE_SSL_REDIRECT'], True)

    def test_own_render_host_is_always_allowed(self):
        self.assertIn(HOST, self.values(**RENDER, SECRET_KEY='k')['ALLOWED_HOSTS'])
        self.assertEqual(self.values(**RENDER, SECRET_KEY='k', ALLOWED_HOSTS=HOST)['ALLOWED_HOSTS'], [HOST])

    def test_render_needs_its_own_secret_key(self):
        """The fallback key is in the repository, so a server using it could be logged into by anyone."""
        for debug in ({}, {'DEBUG': 'True'}, {'DEBUG': 'False'}):
            with self.subTest(debug):
                done = self.load(**RENDER, **debug)
                self.assertNotEqual(done.returncode, 0)
                self.assertIn('SECRET_KEY environment variable must be set', done.stderr)

    def test_local_development_is_unchanged(self):
        got = self.values(DEBUG='True')
        self.assertIs(got['DEBUG'], True)
        self.assertTrue(got['SECRET_KEY'])
        self.assertIn('.onrender.com', got['ALLOWED_HOSTS'])
        self.assertIs(self.values()['DEBUG'], False)

    def test_render_keeps_uploaded_files_in_the_database(self):
        """Render's own filesystem is emptied on every deploy."""
        self.assertEqual(self.values(**RENDER, SECRET_KEY='k')['default'], 'DatabaseStorage')
        self.assertEqual(self.values(**RENDER, SECRET_KEY='k', UPLOADS_IN_DATABASE='false')['default'],
                         'FileSystemStorage')
        self.assertEqual(self.values(DEBUG='True')['default'], 'FileSystemStorage')

    def test_static_files_are_compressed_and_have_a_hash_in_their_name(self):
        self.assertEqual(self.values(**RENDER, SECRET_KEY='k')['staticfiles'], 'CompressedManifestStaticFilesStorage')
