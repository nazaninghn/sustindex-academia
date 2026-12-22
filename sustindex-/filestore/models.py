from django.db import models


class StoredFile(models.Model):
    """An uploaded file kept in the database. `name` is what the FileField holds."""
    name = models.CharField(max_length=255, unique=True)
    size = models.PositiveBigIntegerField()
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return self.name


class StoredChunk(models.Model):
    """One piece of a file. Small pieces keep the memory use of a big file low."""
    file = models.ForeignKey(StoredFile, on_delete=models.CASCADE, related_name='chunks')
    position = models.PositiveIntegerField()
    data = models.BinaryField()

    class Meta:
        ordering = ['position']
        constraints = [models.UniqueConstraint(fields=['file', 'position'], name='filestore_chunk_position')]
