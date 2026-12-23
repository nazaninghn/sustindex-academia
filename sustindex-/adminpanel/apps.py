from django.apps import AppConfig


class AdminPanelConfig(AppConfig):
    default_auto_field = 'django.db.models.BigAutoField'
    name = 'adminpanel'
    verbose_name = 'Admin console API'

    def ready(self):
        from sustindex import text_search  # noqa: F401 — adds the has_text lookup before the first query
